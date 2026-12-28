import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { jwtSecret } from '../config/env';
import Admin, { roleKey } from '../models/Admin';
import User from '../models/User';

let io: SocketIOServer;

interface SocketUser {
  id: string;
  role: 'user' | 'admin';
  /** Fixed role of a staff member, empty for admins. */
  staff?: string;
}

export const initSocket = (server: HttpServer) => {
  io = new SocketIOServer(server, {
    cors: {
      origin: [
        process.env.FRONTEND_URL || 'http://localhost:3000',
        process.env.ADMIN_URL || 'http://localhost:3001',
      ],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
    if (!token) return next(new Error('Authentication error'));

    try {
      const decoded = jwt.verify(token, jwtSecret()) as { id: string; role?: string };
      const role: SocketUser['role'] = decoded.role === 'admin' ? 'admin' : 'user';
      // A valid token is not enough: the account may have been deleted or deactivated since.
      const admin = role === 'admin' ? await Admin.findOne({ _id: decoded.id, isActive: true }).populate('role', 'name key permissions') : null;
      const exists = role === 'admin' ? admin : await User.exists({ _id: decoded.id, isActive: true });
      if (!exists) return next(new Error('Authentication error'));

      (socket as any).user = { id: decoded.id, role, staff: admin ? roleKey(admin) : '' };
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket as any).user as SocketUser;
    
    if (user.role === 'admin') {
      // staff_room only hears that something changed. The rooms with names and texts are for
      // people who see everyone's work: not for experts, and chats not for sales.
      socket.join(['staff_room', `admin_${user.id}`]);
      if (user.staff !== 'expert') socket.join('admin_room');
      if (!['expert', 'sales'].includes(user.staff || '')) socket.join('admin_chats');
      console.log(`Admin connected: ${socket.id}`);
    } else {
      socket.join(`user_${user.id}`);
      console.log(`User connected and joined user_${user.id}: ${socket.id}`);
    }

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    throw new Error('Socket.io not initialized!');
  }
  return io;
};
