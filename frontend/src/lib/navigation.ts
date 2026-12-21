import type { LucideIcon } from "lucide-react";
import {
  CalendarCheck,
  CalendarOff,
  History,
  LayoutDashboard,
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
    label: "Explore Meals",
    href: "/meals",
    icon: UtensilsCrossed,
    description: "Browse campus vendors and menus",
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
    label: "Food Wallet",
    href: "/wallet",
    icon: Wallet,
    description: "Meal credits and ledger transactions",
  },
  {
    label: "Absence Management",
    href: "/absences",
    icon: CalendarOff,
    description: "Declare absences before meal cutoff",
  },
  {
    label: "Meal History",
    href: "/history",
    icon: History,
    description: "Collected, missed, and nutrition tracker",
  },
  {
    label: "Voting & Feedback",
    href: "/voting",
    icon: Vote,
    description: "Weekly menu polls and meal ratings",
  },
  {
    label: "Profile",
    href: "/profile",
    icon: User,
    description: "Student account and preferences",
  },
];
