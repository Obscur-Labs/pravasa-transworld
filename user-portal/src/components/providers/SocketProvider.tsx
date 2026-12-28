'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/auth.store';
import { getChatNews, markChatRead } from '@/lib/api';
import { useToast } from '@/components/ui/use-toast';

interface SocketContextType {
  socket: Socket | null;
  unreadCount: number;
  fetchNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  deleteAllNotifications: () => Promise<void>;
  notifications: any[];
  /** Chat messages from the team not read yet. */
  chatNews: number;
  /** Goes up when something new is in the chat. */
  chatVersion: number;
  markChatSeen: () => void;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  unreadCount: 0,
  fetchNotifications: async () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
  deleteNotification: async () => {},
  deleteAllNotifications: async () => {},
  notifications: [],
  chatNews: 0,
  chatVersion: 0,
  markChatSeen: () => {},
});

export const useSocket = () => useContext(SocketContext);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [chatNews, setChatNews] = useState(0);
  const [chatVersion, setChatVersion] = useState(0);
  const { token, isAuthenticated } = useAuthStore();
  const { toast } = useToast();

  const refreshChat = useCallback(() => { getChatNews().then((r) => setChatNews(r.data.data.news)).catch(() => {}); }, []);
  const markChatSeen = useCallback(() => { markChatRead().then(() => setChatNews(0)).catch(() => {}); }, []);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/user/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && data.data) {
        setNotifications(data.data.notifications || []);
      }
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  const markAsRead = async (id: string) => {
    if (!token) return;
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/user/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
    } catch (err) {}
  };

  const markAllAsRead = async () => {
    if (!token) return;
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/user/notifications/read-all`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {}
  };

  const deleteNotification = async (id: string) => {
    if (!token) return;
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/user/notifications/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.filter((n) => n._id !== id));
    } catch (err) {}
  };

  const deleteAllNotifications = async () => {
    if (!token) return;
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/user/notifications/all`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications([]);
    } catch (err) {}
  };

  useEffect(() => {
    if (isAuthenticated && token) {
      fetchNotifications();

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
      const socketUrl = apiUrl.startsWith('http') ? new URL(apiUrl).origin : apiUrl;
      
      const socketInstance = io(socketUrl, {
        auth: { token }
      });

      socketInstance.on('notification', (newNotif) => {
        setNotifications((prev) => [newNotif, ...prev]);
        toast({
          title: `🔔 ${newNotif.title}`,
          description: newNotif.message,
          variant: 'default',
        });
      });

      socketInstance.on('chat_changed', () => { setChatVersion((v) => v + 1); refreshChat(); });

      // Sockets don't run on every host, so the chat count also polls slowly.
      refreshChat();
      const poll = setInterval(refreshChat, 60 * 1000);

      setSocket(socketInstance);
      return () => { clearInterval(poll); socketInstance.disconnect(); };
    }
  }, [isAuthenticated, token, refreshChat]);

  const unreadCount = Array.isArray(notifications)
    ? notifications.filter((n) => !n.read).length
    : 0;

  return (
    <SocketContext.Provider
      value={{ socket, notifications, unreadCount, fetchNotifications, markAsRead, markAllAsRead, deleteNotification, deleteAllNotifications, chatNews, chatVersion, markChatSeen }}
    >
      {children}
    </SocketContext.Provider>
  );
}
