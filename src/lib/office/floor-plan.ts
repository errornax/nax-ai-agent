/**
 * The virtual office floor plan.
 *
 * The office is laid out on a grid measured in metres. The origin is the
 * centre of the building, with +X running east and +Z running south.
 *
 * Nine areas: the CEO's executive office, customer operations, supplier
 * research, purchasing, finance, quality control, delivery, the conference
 * room, and the central operations room.
 *
 * Every area is defined here so that the 3D scene, the 2D fallback and the
 * navigation menu all read the same source.
 */

export type DepartmentId =
  | "executive"
  | "customer_operations"
  | "supplier_research"
  | "purchasing"
  | "finance"
  | "quality_control"
  | "delivery"
  | "conference"
  | "operations_room";

export interface DepartmentArea {
  id: DepartmentId;
  /** The English label. */
  label: string;
  /** The Arabic label. */
  labelAr: string;
  /** A short description of what the department does. */
  description: string;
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
}

/**
 * The building envelope.
 */
export const OFFICE_BOUNDS = {
  width: 40,
  depth: 28,
  wallHeight: 3.4,
  wallThickness: 0.18,
} as const;

/**
 * The nine areas of the office.
 */
export const DEPARTMENTS: DepartmentArea[] = [
  {
    id: "executive",
    label: "Executive Office",
    labelAr: "مكتب الرئيس التنفيذي",
    description: "Alexander Morgan reviews company operations and coordinates the team.",
    x: -13,
    z: -9.5,
    width: 12,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#38bdf8",
    role: "ceo",
    enclosed: true,
    glass: false,
  },
  {
    id: "customer_operations",
    label: "Customer Operations",
    labelAr: "عمليات العملاء",
    description: "Sarah Mitchell receives and validates customer orders.",
    x: -1,
    z: -9.5,
    width: 10,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#f472b6",
    role: "customer_operations",
    enclosed: true,
    glass: true,
  },
  {
    id: "supplier_research",
    label: "Supplier Research",
    labelAr: "أبحاث الموردين",
    description: "Daniel Chen researches products and supplier availability.",
    x: 9,
    z: -9.5,
    width: 10,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#34d399",
    role: "supplier_research",
    enclosed: true,
    glass: true,
  },
  {
    id: "conference",
    label: "Conference Room",
    labelAr: "غرفة الاجتماعات",
    description: "The meeting room, where the team reviews reports together.",
    x: -13,
    z: 0,
    width: 12,
    depth: 8,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#c084fc",
    enclosed: true,
    glass: true,
  },
  {
    id: "operations_room",
    label: "Central Operations",
    labelAr: "غرفة العمليات المركزية",
    description: "The hub of the office, where the team gathers and coordinates.",
    x: -1,
    z: 0,
    width: 10,
    depth: 8,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#e2e8f0",
    enclosed: true,
    glass: true,
  },
  {
    id: "finance",
    label: "Finance & Accounting",
    labelAr: "المالية والمحاسبة",
    description: "James Wilson reconciles payments and keeps the accounts.",
    x: 9,
    z: 0,
    width: 10,
    depth: 8,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#fbbf24",
    role: "finance",
    enclosed: true,
    glass: true,
  },
  {
    id: "purchasing",
    label: "Purchasing & Payment",
    labelAr: "المشتريات والدفع",
    description: "Michael Carter prepares supplier purchases and payments.",
    x: -13,
    z: 9.5,
    width: 12,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#fb923c",
    role: "purchasing",
    enclosed: true,
    glass: true,
  },
  {
    id: "quality_control",
    label: "Quality Assurance",
    labelAr: "ضمان الجودة",
    description: "Sophia Anderson inspects products and blocks invalid deliveries.",
    x: -1,
    z: 9.5,
    width: 10,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#fb7185",
    role: "quality_assurance",
    enclosed: true,
    glass: true,
  },
  {
    id: "delivery",
    label: "Digital Delivery",
    labelAr: "التسليم الرقمي",
    description: "Emma Williams prepares and delivers authorised products.",
    x: 9,
    z: 9.5,
    width: 10,
    depth: 7,
    height: OFFICE_BOUNDS.wallHeight,
    accent: "#60a5fa",
    role: "digital_delivery",
    enclosed: true,
    glass: true,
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

/**
 * The desks in each department, positioned around the room.
 *
 * These are generated from the department's bounds so that the furniture
 * follows the architecture rather than being hand-placed.
 */
export function desksFor(department: DepartmentArea): WorkstationSpec[] {
  const desks: WorkstationSpec[] = [];

  // The executive office has one large desk.
  if (department.id === "executive") {
    return [{ x: department.x, z: department.z - 0.5, rotationY: 0 }];
  }

  const columns = department.width >= 11 ? 2 : 2;
  const rows = department.depth >= 8 ? 2 : 1;

  const spacingX = 3.2;
  const spacingZ = 3.0;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      desks.push({
        x:
          department.x +
          (column - (columns - 1) / 2) * spacingX +
          (department.width < 11 ? 1.6 : 0),
        z:
          department.z +
          (row - (rows - 1) / 2) * spacingZ +
          (department.depth < 8 ? 1.4 : 0),
        rotationY: 0,
      });
    }
  }

  return desks;
}

/**
 * The meeting table in the conference room.
 */
export const CONFERENCE_TABLE = {
  x: -13,
  z: 0,
  width: 4.4,
  depth: 1.8,
  height: 0.75,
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
