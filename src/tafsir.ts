export const TAFSIR_VERSION = "v1";
export const TAFSIR_SOURCE_BASE_URL = "https://equran.id/api/v2/tafsir";

export const QURAN_AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99,
  128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34,
  30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29,
  18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12,
  12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19,
  36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
] as const;

export const QURAN_SURAH_COUNT = QURAN_AYAH_COUNTS.length;
export const QURAN_AYAH_COUNT = QURAN_AYAH_COUNTS.reduce(
  (total, count) => total + count,
  0,
);

export type SourceTafsirEntry = {
  ayat: number;
  teks: string;
};

export type SourceTafsirData = {
  nomor: number;
  nama: string;
  namaLatin: string;
  jumlahAyat: number;
  tempatTurun: string;
  arti: string;
  tafsir: SourceTafsirEntry[];
};

export type SourceTafsirResponse = {
  code: number;
  message: string;
  data: SourceTafsirData;
};

export type TafsirAsset = {
  code: 200;
  message: "Data retrieved successfully";
  data: {
    surat: {
      nomor: number;
      nama: string;
      namaLatin: string;
      jumlahAyat: number;
      tempatTurun: string;
      arti: string;
    };
    ayat: number;
    teks: string;
  };
  source: {
    name: "EQuran.id";
    url: string;
  };
};

export const sourceUrlFor = (surah: number) =>
  `${TAFSIR_SOURCE_BASE_URL}/${surah}`;

export const createTafsirAsset = (
  source: SourceTafsirData,
  entry: SourceTafsirEntry,
): TafsirAsset => ({
  code: 200,
  message: "Data retrieved successfully",
  data: {
    surat: {
      nomor: source.nomor,
      nama: source.nama,
      namaLatin: source.namaLatin,
      jumlahAyat: source.jumlahAyat,
      tempatTurun: source.tempatTurun,
      arti: source.arti,
    },
    ayat: entry.ayat,
    teks: entry.teks,
  },
  source: {
    name: "EQuran.id",
    url: sourceUrlFor(source.nomor),
  },
});

export const validateSourceResponse = (
  value: unknown,
  expectedSurah: number,
): SourceTafsirResponse => {
  if (!isRecord(value)) {
    throw new Error(`Surat ${expectedSurah}: response is not an object`);
  }

  if (value.code !== 200 || !isRecord(value.data)) {
    throw new Error(`Surat ${expectedSurah}: source returned a non-200 response`);
  }

  const data = value.data;
  const expectedAyahs = QURAN_AYAH_COUNTS[expectedSurah - 1];

  if (
    data.nomor !== expectedSurah ||
    data.jumlahAyat !== expectedAyahs ||
    typeof data.nama !== "string" ||
    typeof data.namaLatin !== "string" ||
    typeof data.tempatTurun !== "string" ||
    typeof data.arti !== "string" ||
    !Array.isArray(data.tafsir)
  ) {
    throw new Error(`Surat ${expectedSurah}: invalid source metadata`);
  }

  if (data.tafsir.length !== expectedAyahs) {
    throw new Error(
      `Surat ${expectedSurah}: expected ${expectedAyahs} tafsir entries, received ${data.tafsir.length}`,
    );
  }

  for (let index = 0; index < data.tafsir.length; index++) {
    const entry = data.tafsir[index];
    const expectedAyah = index + 1;

    if (
      !isRecord(entry) ||
      entry.ayat !== expectedAyah ||
      typeof entry.teks !== "string" ||
      entry.teks.trim().length === 0
    ) {
      throw new Error(
        `Surat ${expectedSurah}: invalid tafsir for ayat ${expectedAyah}`,
      );
    }
  }

  return value as SourceTafsirResponse;
};

export const validateTafsirAsset = (
  value: unknown,
  expectedSurah: number,
  expectedAyah: number,
): TafsirAsset => {
  if (
    !isRecord(value) ||
    value.code !== 200 ||
    !isRecord(value.data) ||
    !isRecord(value.data.surat) ||
    value.data.surat.nomor !== expectedSurah ||
    value.data.surat.jumlahAyat !== QURAN_AYAH_COUNTS[expectedSurah - 1] ||
    value.data.ayat !== expectedAyah ||
    typeof value.data.teks !== "string" ||
    value.data.teks.trim().length === 0 ||
    !isRecord(value.source) ||
    value.source.name !== "EQuran.id" ||
    value.source.url !== sourceUrlFor(expectedSurah)
  ) {
    throw new Error(`Invalid tafsir asset ${expectedSurah}/${expectedAyah}`);
  }

  return value as TafsirAsset;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
