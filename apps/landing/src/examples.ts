import type { Language, Length } from "@wordlex/domain/track";

/**
 * Three Guesses per Track for the board on the home page. The last one solves it. That word must
 * stay out of the Answer Pool, or this page could give away a Daily. `examples.test.ts` checks it.
 */
export const EXAMPLES: Record<Language, Record<Length, readonly [string, string, string]>> = {
  en: {
    5: ["CRANE", "MAJOR", "MANGO"],
    6: ["PLANET", "PARADE", "PAPAYA"],
    7: ["MORNING", "STORAGE", "ORANGES"],
  },
  id: {
    5: ["RUMAH", "BAKAR", "BAKSO"],
    6: ["BURUNG", "KURANG", "DURIAN"],
    7: ["BELAJAR", "MASAKAN", "RUMAHKU"],
  },
  su: {
    5: ["HUJAN", "PANON", "ONCOM"],
    6: ["LEMBUR", "BAHASA", "BUDAYA"],
    7: ["KEMBANG", "GAMELAN", "KAREDOK"],
  },
  jv: {
    5: ["KEWAN", "WENGI", "GUDEG"],
    6: ["BARANG", "WAYANG", "JARANE"],
    7: ["SEKOLAH", "KEMBANG", "WAYANGE"],
  },
  af: {
    5: ["SKOEN", "BLOOT", "BROOD"],
    6: ["KAMERA", "PROSES", "PROTEA"],
    7: ["GEBRUIK", "BESTUUR", "BILTONG"],
  },
};
