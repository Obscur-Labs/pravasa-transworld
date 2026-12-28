'use client';
import { MessageCircle } from 'lucide-react';
import { useBusinessInfo, whatsappHref } from '@/lib/business';

export default function NotFoundWhatsApp() {
  const [phone] = useBusinessInfo().phones;
  if (!phone) return null;
  return (
    <a href={whatsappHref(phone)} target="_blank" rel="noopener noreferrer"
      className="btn-key btn-key-green">
      <MessageCircle className="w-4 h-4" />WhatsApp us
    </a>
  );
}
