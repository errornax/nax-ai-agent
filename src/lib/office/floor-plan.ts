/**
 * The virtual office floor plan.
 *
 * The office is laid out on a grid measured in metres. The origin is the
 * centre of the building, with +X running east and +Z running south.
 *
 * Eleven areas remain: seven private workspaces, a meeting room, a
 * reception, a collaboration bay and a break area. Each workspace has
 * exactly one desk. The shared rooms have none.
 *
 * Every area is defined here so that the 3D scene, the 2D fallback and the
 * navigation menu all read the same source.
 */

export type DepartmentId =
  | "reception"
  | "executive"
  | "customer_operations"
  | "supplier_research"
  | "purchasing"
  | "finance"
  | "quality_control"
  | "delivery"
  | "boardroom"
  | "collaboration"
  | "break_area";

export type DepartmentKind =
  | "workspace"
  | "reception"
  | "meeting"
  | "lounge";

export interface DepartmentArea {
  id: DepartmentId;
  /** The English label. */
  label: string;
  /** The Arabic label. */
  labelAr: string;
  /** A short description of what the department does. */
  description: string;
  /** The Arabic description of what the department does. */
  descriptionAr: string;
  /** The centre of the area, in metres. */
  x: number;
  z: number;
  /** The size of the area, in metres. */
  width: number;
  depth: number;
  /** The height of the floor-to-ceiling partition. */
  height: number;
  /** The accent colour used for the area's lighting and signage. */
  accent: string;
  /** The employee role that works in this area, if any. */
  role?: string;
  /** Whether the area is enclosed by walls. */
  enclosed: boolean;
  /** Whether the area has a glass partition. */
  glass: boolean;
  /** What kind of space this is — drives the furniture and the camera framing. */
  kind: DepartmentKind;
}

/**
 * The building envelope.
 *
 * Three columns of rooms sit under the north windows. A shallow lobby
 * holds reception and the break area along the south edge.
 */
export const OFFICE_BOUNDS = {
  width: 16.2,
  depth: 18.4,
  wallHeight: 3.4,
  wallThickness: 0.2,
} as const;

/** The depth of the southern lobby band. */
export const LOBBY_DEPTH = 3.5;

/**
 * The southern edge of the operating rooms.
 *
 * The lobby band starts here, so the two never overlap.
 */
export const LOBBY_EDGE_Z = 5.08;

const WEST_X = -4.72;
const MID_X = 0.45;
const EAST_X = 5.17;
const WEST_WIDTH = 5.4;
const OFFICE_WIDTH = 4.5;
const ROOM_DEPTH = 4.3;
const NORTH_Z = -6.35;
const MIDDLE_Z = -1.83;
const SOUTH_Z = 2.69;
const LOBBY_Z = 6.83;

/**
 * The eleven areas of the office.
 *
 * North row: the CEO, customer operations and supplier research.
 * Middle row: the meeting room, purchasing and digital delivery.
 * South row: finance, quality assurance, and the open collaboration bay.
 * Lobby: reception on the west, the break area on the east.
 */
export const DEPARTMENTS: DepartmentArea[] = [
  {
    id: "executive",
    label: "Executive Office",
    labelAr: "مكتب الرئيس التنفيذي",
    description: "The CEO's private office — strategy, proposals and company oversight.",
    descriptionAr: "مكتب الرئيس التنفيذي — الاستراتيجية والمقترحات ورقابة الشركة.",
    x: WEST_X,
    z: NORTH_Z,
    width: WEST_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#2f6b52",
    role: "ceo",
    enclosed: true,
    glass: false,
    kind: "workspace",
  },
  {
    id: "customer_operations",
    label: "Customer Operations",
    labelAr: "عمليات العملاء",
    description: "Customer requests, communication and operational support.",
    descriptionAr: "طلبات العملاء والتواصل والدعم التشغيلي.",
    x: MID_X,
    z: NORTH_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#4a7c8c",
    role: "customer_operations",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "supplier_research",
    label: "Supplier Research",
    labelAr: "أبحاث الموردين",
    description: "Supplier discovery, supplier evaluation and market research.",
    descriptionAr: "اكتشاف الموردين وتقييمهم وأبحاث السوق.",
    x: EAST_X,
    z: NORTH_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#5b7f5f",
    role: "supplier_research",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "boardroom",
    label: "Boardroom",
    labelAr: "قاعة الاجتماعات",
    description: "The shared meeting room. It has a table and chairs, and no personal workstation.",
    descriptionAr: "قاعة الاجتماعات المشتركة. فيها طاولة ومقاعد، ولا توجد محطة عمل شخصية.",
    x: WEST_X,
    z: MIDDLE_Z,
    width: WEST_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#8a6f4e",
    enclosed: true,
    glass: true,
    kind: "meeting",
  },
  {
    id: "purchasing",
    label: "Purchasing",
    labelAr: "المشتريات",
    description: "Supplier research, purchase proposals and purchase workflow.",
    descriptionAr: "أبحاث الموردين ومقترحات الشراء ومسار الشراء.",
    x: MID_X,
    z: MIDDLE_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#a5703f",
    role: "purchasing",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "delivery",
    label: "Digital Delivery",
    labelAr: "التسليم الرقمي",
    description: "Order fulfilment, delivery coordination and customer support activity.",
    descriptionAr: "تنفيذ الطلبات وتنسيق التسليم وأنشطة دعم العملاء.",
    x: EAST_X,
    z: MIDDLE_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#5a6b8c",
    role: "digital_delivery",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "finance",
    label: "Finance & Accounting",
    labelAr: "المالية والمحاسبة",
    description: "Revenue, expenses, reconciliation and financial reporting.",
    descriptionAr: "الإيرادات والمصروفات والمطابقة والتقارير المالية.",
    x: WEST_X,
    z: SOUTH_Z,
    width: WEST_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#8a7a4e",
    role: "finance",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "quality_control",
    label: "Risk & Quality",
    labelAr: "المخاطر والجودة",
    description: "Risk assessment, quality review, compliance and approval monitoring.",
    descriptionAr: "تقييم المخاطر ومراجعة الجودة والامتثال ومتابعة الموافقات.",
    x: MID_X,
    z: SOUTH_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#8c5b5b",
    role: "quality_assurance",
    enclosed: true,
    glass: true,
    kind: "workspace",
  },
  {
    id: "collaboration",
    label: "Collaboration Area",
    labelAr: "منطقة التعاون",
    description: "One shared table for working through a problem together. There is no computer desk.",
    descriptionAr: "طاولة مشتركة لمعالجة مسألة معاً. لا يوجد مكتب حاسوب.",
    x: EAST_X,
    z: SOUTH_Z,
    width: OFFICE_WIDTH,
    depth: ROOM_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#7a7a5f",
    enclosed: false,
    glass: false,
    kind: "lounge",
  },
  {
    id: "reception",
    label: "Reception",
    labelAr: "الاستقبال",
    description: "The main entrance, where visitors are received and directed.",
    descriptionAr: "المدخل الرئيسي حيث يُستقبل الزوار ويُوجَّهون.",
    x: -3.11,
    z: LOBBY_Z,
    width: 8.62,
    depth: LOBBY_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#b08d57",
    enclosed: false,
    glass: false,
    kind: "reception",
  },
  {
    id: "break_area",
    label: "Break Area",
    labelAr: "منطقة الاستراحة",
    description: "The coffee corner and the seating where people take a break.",
    descriptionAr: "ركن القهوة والمقاعد التي يستريح فيها الناس.",
    x: 4.44,
    z: LOBBY_Z,
    width: 5.96,
    depth: LOBBY_DEPTH,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#9c7b52",
    enclosed: false,
    glass: false,
    kind: "lounge",
  },
];

export const DEPARTMENT_BY_ID: Record<DepartmentId, DepartmentArea> = DEPARTMENTS.reduce(
  (map, department) => {
    map[department.id] = department;
    return map;
  },
  {} as Record<DepartmentId, DepartmentArea>,
);

/**
 * A workstation, in metres.
 */
export interface WorkstationSpec {
  x: number;
  z: number;
  rotationY: number;
}

/** How far the chair sits in front of the desk origin, in metres. */
const CHAIR_OFFSET = 0.82;

/**
 * The single desk in a workspace.
 *
 * Shared rooms return none. The desk sits just north of the room centre so
 * the chair, and two guest chairs in the executive office, fit inside the
 * room.
 */
export function desksFor(department: DepartmentArea): WorkstationSpec[] {
  if (department.kind !== "workspace") return [];
  return [{ x: department.x, z: department.z - 0.28, rotationY: 0 }];
}

/**
 * Where that department's employee stands: in the chair, facing the monitor.
 *
 * The stored workstation coordinates are left untouched. The scene uses this
 * seat so the person and the one desk stay together after the floor plate
 * was compacted.
 */
export function seatFor(department: DepartmentArea): WorkstationSpec | null {
  const desk = desksFor(department)[0];
  if (!desk) return null;
  return { x: desk.x, z: desk.z + CHAIR_OFFSET, rotationY: Math.PI };
}

/**
 * Where the employee stands while they have no open task.
 *
 * The point stays inside the same room, south of the chair and clear of the
 * desk, so a walk to the workstation does not cross a wall or the desk.
 */
export function standFor(department: DepartmentArea): WorkstationSpec | null {
  const seat = seatFor(department);
  if (!seat) return null;

  const margin = 0.55;
  const southLimit = department.z + department.depth / 2 - margin;
  const desired = Math.min(southLimit, seat.z + 1.05);
  const z = Math.max(seat.z + 0.45, desired);
  return { x: seat.x, z, rotationY: seat.rotationY };
}

/**
 * The meeting table. It is shared furniture, not a workstation.
 */
export const BOARDROOM_TABLE = {
  x: WEST_X,
  z: MIDDLE_Z,
  width: 3.1,
  depth: 1.2,
  height: 0.75,
} as const;

/**
 * The reception counter. It has no computer.
 */
export const RECEPTION_DESK = {
  x: -3.11,
  z: LOBBY_Z - 0.45,
  width: 2.6,
  depth: 0.7,
  height: 1.12,
} as const;

/**
 * The coffee counter in the break area. It has no computer.
 */
export const COFFEE_COUNTER = {
  x: 4.44,
  z: LOBBY_Z - 0.85,
  width: 2.1,
  depth: 0.62,
  height: 1.0,
} as const;

/**
 * Where each employee stands when their workstation is not known.
 */
export const DEPARTMENT_CENTRES: Record<DepartmentId, { x: number; z: number }> =
  DEPARTMENTS.reduce(
    (map, department) => {
      map[department.id] = { x: department.x, z: department.z };
      return map;
    },
    {} as Record<DepartmentId, { x: number; z: number }>,
  );
