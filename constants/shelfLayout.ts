// Bố trí kệ cửa hàng Giày Dép Phúc Sang — dùng cho trang "Sơ đồ kệ" (shelf-map).
//
// Toạ độ lấy theo bản vẽ "SƠ ĐỒ TỦ KỆ TẠI CỬA HÀNG" (đơn vị: pixel của bản vẽ, gốc góc trên-trái,
// trục y hướng xuống). Trang 3D tự đổi sang mét ảo, nên khi cửa hàng sắp xếp lại chỉ cần sửa
// `rect` ở đây.
//
// Quy ước mặt kệ: kệ đôi chạy dọc (trên → dưới bản vẽ) nên hai mặt quay sang trái/phải.
//   Mặt A = bên trái bản vẽ, Mặt B = bên phải.
// `normal` = hướng mặt A quay về, theo trục bản vẽ: [x, y].
//
// Cột "Vị trí" của hàng hoá (KiotViet / CFO Brain) ghi theo `id` dưới đây, ví dụ:
//   K5-A, K5-B (kệ đôi số 5), KT5 (kệ tường 5), T1 (kệ treo 1), K30 (kệ 30, giày đi làm nam),
//   DD1 (đổ đống nam), DD2 (đổ đống nữ), TU3 (tủ 3).
// Xem `parseShelfLocation()` trong src/lib/shelfMap.ts để biết các cách viết được chấp nhận.

export type ShelfKind = 'gondola' | 'wall' | 'hang' | 'bin' | 'cab';
export type FaceKey = 'A' | 'B';

export interface ShelfFace {
  key: FaceKey;
  /** Tên mặt hiện trên tab, ví dụ "Mặt A", "Dép nam" */
  title: string;
  /** Mô tả ngắn vị trí, ví dụ "bên trái" */
  hint: string;
  /** Nhãn in trên sơ đồ 3D cho phần thuộc mặt này (khu đổ đống) */
  label?: string;
  /** Nhóm hàng theo chú thích — chỉ hiển thị khi chưa có hàng ghi vị trí */
  legendGroups?: string[];
}

/** Phần trưng bày nằm chỗ khác nhưng gộp chung danh sách với một mặt của khu này */
export interface ShelfExtraPart {
  rect: [number, number, number, number];
  face: FaceKey;
  kind: 'bin';
  normal: [number, number];
  /** Mô tả để hiện trong bảng thông tin */
  description: string;
}

export interface ShelfDef {
  id: string;
  name: string;
  /** Nhãn ngắn in trên nắp kệ */
  short: string;
  kind: ShelfKind;
  /** [x1, y1, x2, y2] theo pixel bản vẽ */
  rect: [number, number, number, number];
  /** Hướng mặt trước (mặt A) theo trục bản vẽ */
  normal: [number, number];
  /** Chiều cao (mét ảo); bỏ trống = mặc định theo loại */
  height?: number;
  /** true = chỉ đếm số lượng, không xét đủ size (vớ, phụ kiện, đổ đống) */
  qtyOnly?: boolean;
  /** Nhóm hàng theo chú thích bản vẽ — chỉ để hiển thị khi kệ chưa có hàng gán vị trí */
  legendGroups: string[];
  /** Cảnh báo cần người dùng xử lý (ví dụ trùng số kệ) */
  warn?: string;
  /** Các mặt có thể ghi vị trí riêng (K5-A/K5-B, DD1-A/DD1-B). Kệ đôi mặc định có Mặt A/Mặt B. */
  faces?: ShelfFace[];
  /** Phần trưng bày ở chỗ khác nhưng thuộc một mặt của khu này */
  extraParts?: ShelfExtraPart[];
}

const GONDOLA_FACES: ShelfFace[] = [
  { key: 'A', title: 'Mặt A', hint: 'bên trái' },
  { key: 'B', title: 'Mặt B', hint: 'bên phải' },
];

/** Danh sách mặt ghi vị trí riêng của một khu (rỗng = khu một mặt, ghi vị trí không cần -A/-B) */
export function shelfFaces(def: ShelfDef): ShelfFace[] {
  if (def.faces) return def.faces;
  return def.kind === 'gondola' ? GONDOLA_FACES : [];
}

export interface DecorDef {
  id: string;
  label?: string;
  kind: 'counter' | 'cabinet' | 'altar' | 'speaker' | 'stool' | 'mirror' | 'bikebar';
  rect?: [number, number, number, number];
  point?: [number, number];
}

export const SHELF_LAYOUT_ORIGIN = { x: 811, y: 927, pxPerUnit: 20 } as const;

/** Tường ngoài + vách: [x1, y1, x2, y2, chiều cao] */
export const STORE_WALLS: [number, number, number, number, number][] = [
  [30, 350, 1080, 350, 2.4],
  [1380, 350, 1592, 350, 2.4],
  [30, 350, 30, 1505, 2.4],
  [1592, 350, 1592, 1505, 2.4],
  [30, 1505, 1592, 1505, 2.4],
  [550, 698, 550, 1505, 2.4],
  [30, 460, 550, 460, 1.2],
];

export const STORE_FLOOR = { rect: [30, 350, 1592, 1505] as [number, number, number, number] };
export const STORE_YARD = { rect: [30, 130, 1592, 350] as [number, number, number, number], label: 'KHU VỰC SÂN' };

const NW: [number, number] = [-1, 0];
const NE: [number, number] = [1, 0];
const NN: [number, number] = [0, -1];
const NS: [number, number] = [0, 1];

/** Cột x của 6 dãy kệ đôi khu bên phải */
export const GONDOLA_COLUMNS: [number, number][] = [
  [640, 758],
  [790, 908],
  [938, 1057],
  [1087, 1206],
  [1236, 1355],
  [1385, 1503],
];

const LEGEND: Record<number, string[]> = {
  1: ['Giày mủ bé trai'],
  2: ['Giày dép nhí', 'Dép kiểu bé gái'],
  3: ['Dép mủ bé gái'],
  4: ['Sục mủ kiểu nữ', 'Dép mủ nữ'],
  5: ['Dép mủ nữ'],
  6: ['Dép mủ nữ'],
  7: ['Giày sandal nữ'],
  8: [],
  9: [],
  10: ['Giày sandal bé gái', 'Giày sandal bé trai'],
  11: ['Sục kiểu, giày búp bê bé gái', 'Giày sandal bé gái'],
  12: ['Giày thể thao bé gái'],
  13: ['Giày thể thao bé trai'],
  14: ['Giày sandal nam'],
  15: [],
  16: [],
  17: [],
  18: [],
  19: ['Dép mủ nam'],
  20: ['Dép Bitis', 'Dép kiểu nam'],
  21: ['Dép bản da nam'],
  22: ['Dép sale'],
  23: ['Dép bản da nam'],
  24: ['Dép kẹp Bitis', 'Dép kẹp kiểu nam'],
  25: ['Dép kẹp da nam'],
  26: ['Dép 2 quai da nam'],
  27: ['Dép da trung niên'],
  28: ['Dép kẹp da nam'],
};

function gondola(num: number, rect: [number, number, number, number]): ShelfDef {
  return {
    id: `K${num}`,
    name: `Kệ ${num}`,
    short: String(num),
    kind: 'gondola',
    rect,
    normal: NW,
    legendGroups: LEGEND[num] || [],
  };
}

function buildShelves(): ShelfDef[] {
  const out: ShelfDef[] = [];
  const c = GONDOLA_COLUMNS;
  [6, 5, 4, 3, 2, 1].forEach((n, i) => out.push(gondola(n, [c[i][0], n <= 2 ? 697 : 645, c[i][1], 905])));
  [7, 8, 9, 10, 11, 12].forEach((n, i) => out.push(gondola(n, [c[i][0], 943, c[i][1], 1143])));
  [18, 17, 16, 15, 14, 13].forEach((n, i) => out.push(gondola(n, [c[i][0], 1208, c[i][1], 1417])));
  out.push(gondola(20, [145, 580, 263, 787]));
  out.push(gondola(19, [318, 580, 437, 787]));
  (
    [
      [21, 22, 815, 940],
      [23, 24, 983, 1108],
      [26, 25, 1141, 1266],
      [27, 28, 1292, 1417],
    ] as const
  ).forEach(([left, right, y1, y2]) => {
    out.push(gondola(left, [145, y1, 268, y2]));
    out.push(gondola(right, [316, y1, 440, y2]));
  });

  // Kệ 30 (giày đi làm nam): dày bằng Đổ đống nữ (DD2), nằm sát bên trái DD2.
  out.push({
    id: 'K30',
    name: 'Kệ 30',
    short: '30',
    kind: 'wall',
    rect: [30, 462, 680, 525],
    normal: NS,
    legendGroups: ['Giày đi làm nam'],
  });
  out.push({ id: 'K29', name: 'Kệ 29', short: '29', kind: 'wall', height: 5.2, rect: [1088, 442, 1112, 525], normal: NW, qtyOnly: true, legendGroups: ['Lót giày'] });

  const walls: [string, [number, number, number, number], [number, number], string[]][] = [
    ['1', [1533, 697, 1592, 942], NW, ['Giày đá banh', 'Phụ kiện đá banh']],
    ['2', [1533, 942, 1592, 1445], NW, ['Giày cao gót bít']],
    ['3', [1236, 1445, 1533, 1505], NN, ['Giày cao gót có quai']],
    ['4', [610, 1445, 1102, 1505], NN, ['Giày sục thể thao nữ', 'Boot nữ', 'Giày chạy bộ nữ (Nike)']],
    ['5', [552, 965, 610, 1445], NE, ['Giày thể thao nữ']],
    ['6', [552, 698, 610, 965], NE, ['Giày lười nữ', 'Giày vải đi làm nữ', 'Giày thể dục học sinh']],
    ['7', [492, 735, 550, 1445], NW, ['Giày da nam']],
    ['8', [30, 787, 90, 1445], NE, ['Giày thể thao nam']],
    ['9', [30, 525, 90, 787], NE, ['Giày lười đi làm nam']],
  ];
  walls.forEach(([n, rect, normal, groups]) =>
    out.push({ id: `KT${n}`, name: `Kệ tường ${n}`, short: `KT${n}`, kind: 'wall', rect, normal, legendGroups: groups })
  );

  const hangs: [number, number, number, number, string][] = [
    [1, 0, 622, 642, 'Vớ nam (Big, Lado)'],
    [2, 1, 622, 642, 'Vớ nam'],
    [3, 2, 622, 642, 'Vớ nam'],
    [4, 3, 622, 642, 'Vớ nữ'],
    [5, 4, 676, 695, 'Vớ nữ'],
  ];
  hangs.forEach(([n, col, y1, y2, g]) =>
    out.push({ id: `T${n}`, name: `Kệ treo ${n}`, short: `T${n}`, kind: 'hang', rect: [c[col][0], y1, c[col][1], y2], normal: NN, qtyOnly: true, legendGroups: [g] })
  );

  out.push({
    id: 'DD1',
    name: 'Đổ đống nam',
    short: 'ĐĐ NAM',
    kind: 'bin',
    rect: [30, 392, 1072, 460],
    normal: NN,
    qtyOnly: true,
    legendGroups: ['Tổ ong, Asia, giày mủ nam', 'Sục mủ nam', 'Dép nhà tắm', 'Dép xốp kẹp, bản'],
  });
  out.push({ id: 'DD2', name: 'Đổ đống nữ', short: 'ĐĐ NỮ', kind: 'bin', rect: [683, 462, 1072, 525], normal: NS, qtyOnly: true, legendGroups: ['Đổ đống dép nữ', 'Dép mủ bà', 'Sục mủ nữ'] });
  out.push({ id: 'TU3', name: 'Tủ 3', short: 'TỦ 3', kind: 'cab', rect: [1550, 360, 1592, 645], normal: NW, qtyOnly: true, legendGroups: ['Phụ kiện bán kèm', 'Bọc đựng đồ'] });
  return out;
}

export const STORE_SHELVES: ShelfDef[] = buildShelves();

export const STORE_DECOR: DecorDef[] = [
  { id: 'cashier', kind: 'counter', label: 'BÀN TÍNH TIỀN', rect: [1385, 360, 1528, 645] },
  { id: 'tu1', kind: 'cabinet', label: 'TỦ 1', rect: [492, 698, 550, 735] },
  { id: 'tu2', kind: 'cabinet', label: 'TỦ 2', rect: [1532, 222, 1592, 345] },
  { id: 'ong-dia', kind: 'altar', label: 'ÔNG ĐỊA', rect: [492, 635, 610, 698] },
  { id: 'loa', kind: 'speaker', point: [1100, 398] },
  { id: 'khoa-xe', kind: 'bikebar', rect: [1015, 335, 1122, 348] },
  ...[[205, 955], [378, 955], ...GONDOLA_COLUMNS.map(col => [(col[0] + col[1]) / 2, 1158])].map(
    ([x, y], i): DecorDef => ({ id: `ghe-${i}`, kind: 'stool', point: [x, y] })
  ),
  ...GONDOLA_COLUMNS.flatMap((col, i) =>
    [936, 1201].map((y, j): DecorDef => ({ id: `guong-${i}-${j}`, kind: 'mirror', point: [(col[0] + col[1]) / 2, y] }))
  ),
];

/**
 * Số kệ trong Cài đặt › Kệ hàng cho các khu không phải kệ đôi: số 1–30 = kệ cùng số (K1–K30),
 * 41–49 = kệ tường 1–9, 51–55 = kệ treo 1–5, 61/62 = đổ đống nam/nữ, 63 = tủ 3.
 */
export const SPECIAL_SHELF_NUMBERS: { number: number; id: string }[] = [
  ...Array.from({ length: 9 }, (_, i) => ({ number: 41 + i, id: `KT${i + 1}` })),
  ...Array.from({ length: 5 }, (_, i) => ({ number: 51 + i, id: `T${i + 1}` })),
  { number: 61, id: 'DD1' },
  { number: 62, id: 'DD2' },
  { number: 63, id: 'TU3' },
];

export const isSpecialShelfNumber = (n: number) => SPECIAL_SHELF_NUMBERS.some(x => x.number === n);

/** Số kệ trong bảng gán → mã kệ trên bản vẽ (K5, KT1, T2, DD1, TU3…) */
export const shelfIdOfNumber = (n: number): string => SPECIAL_SHELF_NUMBERS.find(x => x.number === n)?.id ?? `K${n}`;

/** Mã kệ trên bản vẽ → số trong bảng gán (null nếu không có số) */
export const shelfNumberOfId = (id: string): number | null => {
  const special = SPECIAL_SHELF_NUMBERS.find(x => x.id === id);
  if (special) return special.number;
  const m = /^K(\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
};
