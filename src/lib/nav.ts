import {
  FileSpreadsheet,
  LayoutDashboard, Tv, Layers, ListChecks, DoorOpen, Award, UserPlus, Users, ClipboardList, FileUp,
  Medal, Download, Grid3x3, Swords, Armchair, Gavel, Printer, Keyboard, Trophy, ScrollText, ShieldCheck, History, SlidersHorizontal, CalendarRange, CalendarClock,
  type LucideIcon,
} from "lucide-react";
import type { Action } from "@/lib/auth/permissions";

export type NavItem = { key: string; href: string; icon: LucideIcon; needs?: Action };
export type NavGroup = { key: string; items: NavItem[] };

/** Single source of truth for the sidebar, mobile tab bar and command palette. Labels: common.nav.<key>. */
export const NAV: NavGroup[] = [
  { key: "overview", items: [
    { key: "dashboard", href: "/dashboard", icon: LayoutDashboard },
    { key: "board", href: "/board", icon: Tv },
  ] },
  { key: "setup", items: [
    { key: "edition", href: "/setup/edition", icon: CalendarRange, needs: "setup.manage" },
    { key: "categories", href: "/setup/categories", icon: Layers, needs: "setup.manage" },
    { key: "events", href: "/setup/events", icon: Medal, needs: "setup.manage" },
    { key: "schemes", href: "/setup/schemes", icon: ListChecks, needs: "setup.manage" },
    { key: "rooms", href: "/setup/rooms", icon: DoorOpen, needs: "setup.manage" },
    { key: "markSheet", href: "/setup/mark-sheet", icon: FileSpreadsheet, needs: "setup.manage" },
    { key: "templates", href: "/setup/templates", icon: Award, needs: "certificates.manage" },
  ] },
  { key: "registration", items: [
    { key: "register", href: "/registration/register", icon: UserPlus, needs: "registration.write" },
    { key: "entries", href: "/registration/entries", icon: ClipboardList, needs: "registration.write" },
    { key: "people", href: "/registration/people", icon: Users, needs: "registration.write" },
    { key: "import", href: "/registration/import", icon: FileUp, needs: "registration.write" },
  ] },
  { key: "competition", items: [
    { key: "planning", href: "/competition/planning", icon: Grid3x3, needs: "planning.manage" },
    { key: "rounds", href: "/competition/rounds", icon: Swords, needs: "planning.manage" },
    { key: "seating", href: "/competition/seating", icon: Armchair, needs: "planning.manage" },
    { key: "timetable", href: "/competition/timetable", icon: CalendarClock, needs: "planning.manage" },
    { key: "judges", href: "/competition/judges", icon: Gavel, needs: "judges.manage" },
    { key: "printCenter", href: "/competition/print", icon: Printer, needs: "planning.manage" },
    { key: "markEntry", href: "/competition/marks", icon: Keyboard, needs: "marks.enter" },
  ] },
  { key: "results", items: [
    { key: "resultsApproval", href: "/results", icon: Trophy },
    { key: "certificates", href: "/certificates", icon: ScrollText, needs: "certificates.manage" },
  ] },
  { key: "admin", items: [
    { key: "users", href: "/admin/users", icon: ShieldCheck, needs: "users.manage" },
    { key: "audit", href: "/admin/audit", icon: History, needs: "audit.read" },
    { key: "export", href: "/admin/export", icon: Download, needs: "users.manage" },
    { key: "settings", href: "/admin/settings", icon: SlidersHorizontal, needs: "setup.manage" },
  ] },
];

