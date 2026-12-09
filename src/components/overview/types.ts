import type { BadgeTone } from "@/components/ui/StatusBadge";

export interface StatCardData {
  label: string;
  value: string;
  hint?: string;
}

export interface EmployeeRow {
  id: string;
  name: string;
  title: string;
  statusLabel: string;
  statusTone: BadgeTone;
}

export interface OrderRow {
  id: string;
  reference: string;
  customerName: string;
  customerEmail: string;
  status: string;
  statusTone: BadgeTone;
  totalAmount: string;
  currency: string;
  createdAt: string;
}

export interface ActivityRow {
  id: string;
  action: string;
  actorName: string | null;
  createdAt: string;
}
