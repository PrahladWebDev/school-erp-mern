import React from 'react';
import {
  AlarmClock, AlertTriangle, Award, BadgeCheck, BarChart3, Bell, BookOpen, BookOpenCheck, Briefcase, Bus, Cake, CalendarDays, Camera, Check,
  CheckCircle2, ClipboardList, Clock, Coffee, ConciergeBell, Contact, CreditCard, DoorOpen, Download, Eye, EyeOff, FileText, Folder, GraduationCap, Hourglass, IdCard, IndianRupee,
  Inbox, KeyRound, Landmark, LandPlot, Leaf, Link2, Lock, LogOut, Mail, Map, MapPin, Megaphone, Menu, MessageSquare, NotebookPen, NotebookText, Package, Paintbrush, Paperclip,
  PartyPopper, Pencil, Pin, Printer, Receipt, RefreshCw, Save, Scale, School, Search, Settings, ShieldCheck, Smartphone, Sparkles, Ticket, Trash2, TrendingUp, Trophy,
  Upload, User, UserCheck, Users, Wallet, X, XCircle
} from 'lucide-react';

// One line-icon set for the whole app. Pages may keep writing a plain symbol in
// a title or tab; it is drawn as the matching icon here.
const ICONS = {
  '📊': BarChart3, '🏫': School, '🗺': Map, '💳': CreditCard, '👤': User, '🗓': CalendarDays, '📅': CalendarDays, '🗂': Folder, '👨‍🎓': GraduationCap, '👩‍🎓': GraduationCap, '🎓': GraduationCap,
  '🪪': IdCard, '👩‍🏫': UserCheck, '👨‍🏫': UserCheck, '🏛': Landmark, '🕘': Clock, '💼': Briefcase, '🔑': KeyRound, '✅': CheckCircle2, '📷': Camera, '📈': TrendingUp, '📝': NotebookPen, '🌿': Leaf,
  '📋': ClipboardList, '🏆': Trophy, '🎖': Award, '💰': IndianRupee, '💵': IndianRupee, '💸': Wallet, '📒': NotebookText, '📖': BookOpen, '📚': BookOpenCheck, '🚌': Bus, '🛎': ConciergeBell, '💬': MessageSquare,
  '📢': Megaphone, '📣': Megaphone, '🔔': Bell, '⚙': Settings, '🧾': Receipt, '⚠': AlertTriangle, '📄': FileText, '⏳': Hourglass, '⬇': Download, '⬆': Upload, '📤': Upload, '✓': Check, '✕': X, '✗': X, '❌': XCircle,
  '🔒': Lock, '🔐': Lock, '🔄': RefreshCw, '🔁': RefreshCw, '🔍': Search, '🚪': DoorOpen, '⏰': AlarmClock, '📧': Mail, '📍': MapPin, '☰': Menu, '☕': Coffee, '🎨': Paintbrush, '👁': Eye, '🙈': EyeOff,
  '🧹': Sparkles, '⚖': Scale, '🖨': Printer, '🎉': PartyPopper, '🛡': ShieldCheck, '👑': ShieldCheck, '👪': Users, '👥': Users, '📭': Inbox, '📱': Smartphone, '🏦': Landmark, '⏻': LogOut, '🎫': Ticket, '📌': Pin,
  '💾': Save, '🗑': Trash2, '📎': Paperclip, '🎂': Cake, '📦': Package, '🙋': Contact, '🧍': Contact, '✏': Pencil, '🔗': Link2, '🏅': BadgeCheck, '🏞': LandPlot
};
const clean = (e) => String(e || '').replace(/\uFE0F/g, '');

export function Icon({ e, size = 18, className = '', ...rest }) {
  const Svg = ICONS[clean(e)];
  return Svg ? <Svg size={size} strokeWidth={1.9} className={`icon ${className}`} aria-hidden="true" {...rest} /> : <span className={className}>{e}</span>;
}

// "📄 PDF" → icon + text. Anything else is returned as it is.
const LEAD = /^((?:\p{Extended_Pictographic}|[✓✕✗☰⏻])\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*([\s\S]*)$/u;
export const withIcon = (value, size = 16) => {
  const m = typeof value === 'string' && value.match(LEAD);
  if (!m || !ICONS[clean(m[1])]) return value;
  return <><Icon e={m[1]} size={size} />{m[2] && <span>{m[2]}</span>}</>;
};
