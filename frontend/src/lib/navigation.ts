import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CreditCard,
  History,
  LayoutDashboard,
  MessageSquare,
  QrCode,
  User,
  UtensilsCrossed,
  Vote,
  Wallet,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

export const STUDENT_NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    description: "Daily meal overview and quick actions",
  },
  {
    label: "Meal Plans",
    href: "/plans",
    icon: UtensilsCrossed,
    description: "Discover flexible weekly and monthly plans",
  },
  {
    label: "My Subscription",
    href: "/subscription",
    icon: CalendarCheck,
    description: "Manage flexible meal plans and schedules",
  },
  {
    label: "Meal Calendar",
    href: "/calendar",
    icon: CalendarDays,
    description: "Daily, weekly, and monthly meal schedule",
  },
  {
    label: "Wallet",
    href: "/wallet",
    icon: Wallet,
    description: "Meal credits and ledger transactions",
  },
  {
    label: "Billing & Payments",
    href: "/payments",
    icon: CreditCard,
    description: "Demo payments, retries, and billing history",
  },
  {
    label: "Absences",
    href: "/absences",
    icon: CalendarOff,
    description: "Declare absences before meal cutoff",
  },
  {
    label: "QR Collection",
    href: "/qr-collection",
    icon: QrCode,
    description: "Generate single-use meal pickup QR codes",
  },
  {
    label: "Discover Meals",
    href: "/discover",
    icon: UtensilsCrossed,
    description: "Browse campus vendors and menus",
  },
  {
    label: "Voting",
    href: "/voting",
    icon: Vote,
    description: "Weekly menu polls",
  },
  {
    label: "Feedback",
    href: "/feedback",
    icon: MessageSquare,
    description: "Rate collected meals & suggest dishes",
  },
  {
    label: "Meal History",
    href: "/meal-history",
    icon: History,
    description: "Collected, missed, and absence records",
  },
  {
    label: "Notifications",
    href: "/notifications",
    icon: Bell,
    description: "Account and meal updates",
  },
  {
    label: "Insights",
    href: "/insights",
    icon: BarChart3,
    description: "Meal collection rate, credits & nutrition",
  },
  {
    label: "Profile",
    href: "/profile",
    icon: User,
    description: "Student account and preferences",
  },
];
