/**
 * Data-driven NPC, Story Intro & Lighthouse Relic registry (Chặng 2C).
 *
 * - Strictly focused on basic & intermediate coding concepts (loops, conditionals,
 *   arrays 1D/2D, strings, frequency/marking, prefix sums, sorting, basic greedy).
 * - Adding a new NPC or future world relic is purely appending an entry here.
 */

export type NpcId = "bac-bo" | "co-may" | "cu-long-den" | "be-bap" | "doi-truong-soi" | "cao-sao";

export const HEART_THRESHOLDS = [0, 20, 50, 90, 145, 220] as const;

export interface NpcHeartReward {
  heart: number;
  coins: number;
  tokens: number;
  label: string;
  decorId?: string;
  relicId?: string;
  unlockTag?: string;
}

export interface NpcDef {
  id: NpcId;
  name: string;
  role: string;
  sprite: string;
  station: string;
  favoriteSpecies: number; // 1..5
  accent: string;
  weekendOrStarfallOnly?: boolean;
  bio: string;
  greetings: string[];
  storyByHeart: Record<number, string>;
  rewards: NpcHeartReward[];
}

export const STORY_INTRO_SLIDES = [
  {
    badge: "CHƯƠNG 1 · QUẦN ĐẢO ĐÈN MÂY",
    title: "Cơn Bão Lệch Nhịp",
    text: "Đêm qua, Hải Đăng Ánh Sao bị một lỗi vòng lặp vô hạn làm tắt ngấm và vỡ thành 5 mảnh. 4 hòn đảo trôi dạt xa nhau, còn các bé Mochi thì quên sạch nhịp điệu nên cuộn tròn ngủ gật.",
    npcSprite: "/projects/sunlit-harvest/npcs/cu-long-den.webp",
    speaker: "Cụ Lồng Đèn",
  },
  {
    badge: "BẮT ĐẦU TỪ ĐẢO NHỎ",
    title: "Dạy lại nhịp điệu bằng Code",
    text: "Chào Người Dẫn Nhịp tập sự! Cháu cứ đi dạo bằng WASD hoặc click cỏ cho quen đảo. Khi muốn Mochi tự gặt cả vườn, tưới cây khô hay săn cây đột biến — ghé Trạm Mochi viết vài dòng Python hoặc C++ nhé!",
    npcSprite: "/projects/sunlit-harvest/npcs/co-may.webp",
    speaker: "Cô Mây · Kỹ Sư Mochi",
  },
  {
    badge: "CÙNG NHAU PHỤC HỒI",
    title: "Mở rộng đảo & Thắp sáng Hải Đăng",
    text: "Code càng khéo, Mochi càng gom nhiều Xu Mùa Màng (kể cả lúc cháu tắt máy đi học!). Khi cháu tiến bộ, hòn đảo sẽ dần mở khóa thêm dân làng mới, công trình mới, nhiệm vụ nhận Token quay Gacha Mochi và 5 Mảnh Ánh Sao!",
    npcSprite: "/projects/sunlit-harvest/npcs/bac-bo.webp",
    speaker: "Bác Bơ · Thợ Mộc Kho Đỏ",
  },
] as const;

export const LIGHTHOUSE_RELICS = [
  { id: "relic-1", name: "Mảnh Bình Minh", source: "Đạt 3♥ với Bác Bơ" },
  { id: "relic-2", name: "Mảnh Nhịp Điệu", source: "Đạt 3♥ với Cô Mây" },
  { id: "relic-3", name: "Mảnh Đom Đóm", source: "Đạt 3♥ với Cụ Lồng Đèn" },
  { id: "relic-4", name: "Mảnh Chợ Phiên", source: "Đạt 3♥ với Bé Bắp" },
  { id: "relic-5", name: "Mảnh Cổng Mây", source: "Nâng Đời Đảo Bậc 3" },
] as const;

export const NPC_CATALOG: Record<NpcId, NpcDef> = {
  "bac-bo": {
    id: "bac-bo",
    name: "Bác Bơ",
    role: "Thợ Mộc Kho Đỏ",
    sprite: "/projects/sunlit-harvest/npcs/bac-bo.webp",
    station: "upgrade-barn",
    favoriteSpecies: 3, // Bí ngô
    accent: "#f59e0b",
    bio: "Người dựng chiếc cối xay gió đầu tiên của Thung Lũng Mùa Màng. Rất thích Bí ngô chín rộ!",
    greetings: [
      "Khà khà! Cháu thấy luống đất hôm nay êm không? Có Xu cứ mang qua kho bác mở rộng thêm nhé!",
      "Hồi xưa cả đảo rộng 7×7 cơ đấy. Chỉ cần vài vòng lặp for gọn gàng là Mochi cày sạch bách!",
      "Mẹo nhỏ của bác: nếu 4 quả Bí ngô chín xếp thành ô 2×2, hái 1 quả là nổ Bí Khổng Lồ ×3 Xu đấy!",
    ],
    storyByHeart: {
      1: "Bác giữ lại chiếc cối xay gió trong bản vẽ suốt 10 năm, chờ một Người Dẫn Nhịp trẻ quay về.",
      3: "Cháu làm bác nhớ ngày cả làng cùng thắp đèn thu hoạch! Giữ lấy Mảnh Bình Minh này giúp bác nhé.",
      5: "Hòn đảo lại rộn tiếng cười rồi. Cháu đã là chủ nhân thực thụ của Thung Lũng Mùa Màng!",
    },
    rewards: [
      { heart: 1, coins: 40, tokens: 3, label: "+40 Xu · +3 Token" },
      { heart: 2, coins: 80, tokens: 5, label: "+80 Xu · +5 Token" },
      { heart: 3, coins: 120, tokens: 10, relicId: "relic-1", label: "Mảnh Bình Minh · +10t" },
      { heart: 5, coins: 250, tokens: 20, label: "+250 Xu · +20 Token" },
    ],
  },
  "co-may": {
    id: "co-may",
    name: "Cô Mây",
    role: "Kỹ Sư Mochi",
    sprite: "/projects/sunlit-harvest/npcs/co-may.webp",
    station: "bot-station",
    favoriteSpecies: 4, // Việt quất
    accent: "#38bdf8",
    bio: "Người chế tạo Bot mầm và sửa Trạm Mochi. Hay đùa về mấy lỗi quên dấu hai chấm trong Python!",
    greetings: [
      "Ê này! Đừng đi mãi 1 hàng nữa — thử 2 vòng lặp lồng nhau đi zích-zắc xem Xu tăng vọt cỡ nào!",
      "Khi trời có Sương Giá, cây Đóng Băng cần gọi water() trước rồi mới harvest() nha!",
      "Mỗi lần cháu tối ưu code lên kỷ lục mới, Mochi cũng tự gom nhiều Xu hơn lúc cháu tắt máy đấy!",
    ],
    storyByHeart: {
      1: "Tối qua cô sửa lại ăng-ten Trạm Mochi để nó đọc được cả cell_mutation(x, y) và get_weather() rồi đó!",
      3: "Code của cháu sạch quá! Nhận lấy Mảnh Nhịp Điệu — cô đã mở khóa sẵn bản thiết kế đội hình nhiều Mochi!",
      5: "Cô mà tuyển trợ lý thiết kế đảo mới, người đầu tiên cô gọi chắc chắn là cháu!",
    },
    rewards: [
      { heart: 1, coins: 45, tokens: 3, label: "+45 Xu · +3 Token" },
      { heart: 2, coins: 90, tokens: 5, label: "+90 Xu · +5 Token" },
      { heart: 3, coins: 140, tokens: 10, relicId: "relic-2", label: "Mảnh Nhịp Điệu · +10t" },
      { heart: 5, coins: 260, tokens: 20, label: "+260 Xu · +20 Token" },
    ],
  },
  "cu-long-den": {
    id: "cu-long-den",
    name: "Cụ Lồng Đèn",
    role: "Thủ Thư Ánh Sao",
    sprite: "/projects/sunlit-harvest/npcs/cu-long-den.webp",
    station: "quest-board",
    favoriteSpecies: 5, // Nấm sao
    accent: "#34d399",
    bio: "Người canh giữ Sổ Tay Nông Sản (25 ô) và các cuộn bí kíp thuật toán cơ bản đến tầm trung.",
    greetings: [
      "Mỗi đột biến thời tiết mới sẽ tự động ghi vào Sổ Tay. Cháu đã mở được bao nhiêu ô rồi?",
      "Đừng vội nhảy cóc sang thuật toán khó. Vững vòng lặp, if/else, mảng 1D/2D, cộng dồn và dây chuyền Siêu Máy là chinh phục gọn 10 màn Chiến dịch!",
      "Ghé Bảng Nhiệm Vụ phía sau cụ để rèn đủ 10 màn Chiến dịch, thử Thử Thách Hằng Ngày và gom thêm XP, Token nhé.",
    ],
    storyByHeart: {
      1: "Chiếc đèn trên gậy của cụ chỉ sáng rực khi có ai đó mở được trang mới trong Sổ Tay.",
      3: "Ánh sáng của sự tò mò đẹp thật! Mảnh Đom Đóm này thuộc về người biết học hỏi mỗi ngày.",
      5: "Cả 10 màn Chiến dịch lẫn Xưởng Máy đều đã mở toang cho cháu — mỗi ngày đều có Thử Thách Hằng Ngày mới chờ thử sức!",
    },
    rewards: [
      { heart: 1, coins: 40, tokens: 3, label: "+40 Xu · +3 Token" },
      { heart: 2, coins: 85, tokens: 5, label: "+85 Xu · +5 Token" },
      { heart: 3, coins: 130, tokens: 10, relicId: "relic-3", label: "Mảnh Đom Đóm · +10t" },
      { heart: 5, coins: 250, tokens: 20, label: "+250 Xu · +20 Token" },
    ],
  },
  "be-bap": {
    id: "be-bap",
    name: "Bé Bắp",
    role: "Tiểu Thương Quầy Chợ",
    sprite: "/projects/sunlit-harvest/npcs/be-bap.webp",
    station: "market-stall",
    favoriteSpecies: 2, // Dâu đỏ
    accent: "#fb7185",
    bio: "Ôm sổ giá cả ngày, chuyên giao Hợp Đồng Hằng Ngày đổi lấy Token CodeClass cho học sinh!",
    greetings: [
      "Ái chà! Hôm nay có Hợp Đồng và Đơn Thương Lái mới toanh, làm xong nhớ bấm nhận Xu và Token kẻo qua 0h nha!",
      "Mỗi đảo đều có 1 loại đặc sản mọc nhiều hơn. Ghé Chợ Phiên xem Nông sản sốt giá (+30% Xu) hôm nay, giao đơn hoặc trao đổi với bạn bè cực lời!",
      "Đừng quên tặng Bắp 1 quả Dâu đỏ nếu dư trong kho, Bắp cộng thêm điểm thân thiết cho!",
    ],
    storyByHeart: {
      1: "Bắp đang tập ghi chép bảng giá bằng mảng tần suất — nhanh hơn đếm tay chục lần!",
      3: "Bạn hàng ruột đây rồi! Tặng bạn Mảnh Chợ Phiên nè — nhớ đọc hot_crop() trong code và giao thương tấp nập ở Chợ Phiên với Bắp nhé!",
      5: "Kỷ lục doanh thu Quầy Chợ! Cả quần đảo ai cũng biết tên đảo của bạn!",
    },
    rewards: [
      { heart: 1, coins: 50, tokens: 4, label: "+50 Xu · +4 Token" },
      { heart: 2, coins: 100, tokens: 6, label: "+100 Xu · +6 Token" },
      { heart: 3, coins: 150, tokens: 12, relicId: "relic-4", label: "Mảnh Chợ Phiên · +12t" },
      { heart: 5, coins: 280, tokens: 22, label: "+280 Xu · +22 Token" },
    ],
  },
  "doi-truong-soi": {
    id: "doi-truong-soi",
    name: "Đội Trưởng Sỏi",
    role: "Người Gác Cổng",
    sprite: "/projects/sunlit-harvest/npcs/doi-truong-soi.webp",
    station: "village-portal",
    favoriteSpecies: 1, // Lúa vàng
    accent: "#818cf8",
    bio: "Đứng nghiêm gác Cổng Làng cả ngày, hơi màu mè nhưng rất tốt bụng (và bí mật hơi sợ sâu!).",
    greetings: [
      "Chào chiến binh thuật toán! Cổng Làng đã nối thông sang Quảng Trường cả lớp — ghé thăm vườn bạn tưới phụ nhận Xu và chung tay góp điểm Lễ Hội nhé!",
      "Cháu có thể vào BXH đủ 10 màn Chiến dịch và Đấu Ngày xem replay học cách đi tối ưu của các bạn cùng lớp!",
      "Khi giải bài AC trên CodeClass, nhận Phân Bón Ánh Sao rồi bón thẳng lên cây hoặc gọi bon_phan() trong code Bot nhé!",
    ],
    storyByHeart: {
      1: "Suỵt... nói nhỏ thôi, có mấy hôm nhổ cỏ dại là đội trưởng toàn nhờ Mochi làm hộ!",
      3: "Đảo của cháu tỏa sáng đến mức từ bên kia mây các bạn cũng nhìn thấy rồi đấy!",
      5: "Nghiêm! Chào đón Người Gác Cổng Ánh Sao của toàn lớp!",
    },
    rewards: [
      { heart: 1, coins: 40, tokens: 3, label: "+40 Xu · +3 Token" },
      { heart: 2, coins: 80, tokens: 5, label: "+80 Xu · +5 Token" },
      { heart: 3, coins: 120, tokens: 10, label: "+120 Xu · +10 Token" },
      { heart: 5, coins: 240, tokens: 18, label: "+240 Xu · +18 Token" },
    ],
  },
  "cao-sao": {
    id: "cao-sao",
    name: "Chú Cáo Sao",
    role: "Thương Nhân Bí Ẩn",
    sprite: "/projects/sunlit-harvest/npcs/cao-sao.webp",
    station: "pond",
    favoriteSpecies: 5, // Nấm sao
    accent: "#fbbf24",
    weekendOrStarfallOnly: true,
    bio: "Chỉ ghé mép hồ vào Thứ 7, Chủ Nhật hoặc mỗi khi có Mưa Sao Băng. Rất mê Nấm sao!",
    greetings: [
      "Hì hì, bắt gặp ta rồi à? Khi trời có Mưa Sao Băng, cây Ánh Sao nhân ×6 Xu — đừng bỏ lỡ nhé!",
      "Nếu có Phân Bón Ánh Sao từ việc giải bài AC, bật lên trước khi cử Mochi sẽ dễ gặp đột biến hiếm lắm!",
      "Ta vừa đi qua Mê Cung Đèn Lồng — nơi đó sắp mở cho những ai vững mảng 2D đấy!",
    ],
    storyByHeart: {
      1: "Ít ai chịu trò chuyện với một con cáo mặc áo sao. Cầm chút bụi sao may mắn này đi!",
      3: "Cháu đúng là có duyên với bầu trời đêm. Ta sẽ luôn mang quà ngon mỗi dịp cuối tuần!",
      5: "Tri kỷ của các vì sao! Khi nào Quần Đảo Đèn Mây nối liền, ta sẽ kể cháu nghe bí mật Đảo Thứ Tư.",
    },
    rewards: [
      { heart: 1, coins: 70, tokens: 5, label: "+70 Xu · +5 Token" },
      { heart: 2, coins: 130, tokens: 8, label: "+130 Xu · +8 Token" },
      { heart: 3, coins: 200, tokens: 15, label: "+200 Xu · +15 Token" },
      { heart: 5, coins: 350, tokens: 25, label: "+350 Xu · +25 Token" },
    ],
  },
};

export const NPC_ORDER: NpcId[] = [
  "bac-bo",
  "co-may",
  "cu-long-den",
  "be-bap",
  "doi-truong-soi",
  "cao-sao",
];

export function isValidNpcId(raw: unknown): raw is NpcId {
  return typeof raw === "string" && raw in NPC_CATALOG;
}

export function pointsToHearts(points: number): number {
  let h = 0;
  for (let i = 1; i < HEART_THRESHOLDS.length; i++) {
    if (points >= HEART_THRESHOLDS[i]) h = i;
  }
  return h;
}
