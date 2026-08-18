# PRD: Quran Mushaf CDN Asset Pipeline

Tanggal: 2026-06-12
Owner: Ashiil App
Status: Draft

## Ringkasan

Kita akan membuat asset pipeline untuk memproses data mushaf SVG secara offline/build-time, lalu meng-upload hasil akhirnya ke server/CDN sebagai static files. Tujuannya adalah mengurangi beban proses di aplikasi mobile saat membuka mushaf, swipe halaman, bookmark/highlight ayat, dan perubahan orientasi portrait/landscape.

Data yang saat ini diproses di device akan dipindahkan ke tahap preprocessing:

- Download raw SVG dari MushafDatabase.
- Parse layout ayat dari SVG.
- Hitung area crop/content viewBox.
- Generate ready SVG yang sudah siap render.
- Generate layout JSON untuk tap, bookmark, dan highlight.
- Optimize asset.
- Publish ke CDN/static hosting.

Di runtime, aplikasi mobile cukup fetch file siap pakai dari CDN dan menyimpannya di cache lokal.

## Latar Belakang

Saat ini `QuranDetailScreen` memakai helper di `mushafSvg.ts` untuk mengambil SVG dari:

```txt
https://raw.githubusercontent.com/mushafdatabase/MushafDatabase-Ligature-Based-SVG/main/SVG%20V1.0/{page}.svg
```

Kemudian aplikasi mobile melakukan beberapa proses di device:

- Fetch raw SVG.
- Parse SVG untuk mendapatkan `verseBoxes`, `sectionHeaderBoxes`, dan `contentViewBox`.
- Crop tampilan dengan mengubah `viewBox`.
- Styling SVG sesuai tema.
- Membuat bitmap cache dari SVG.
- Menyimpan hasil ke local filesystem.

Proses ini berjalan cukup berat, terutama saat:

- Pertama kali membuka halaman mushaf.
- Swipe ke halaman yang belum pernah diproses.
- Download offline per juz.
- Rotate portrait ke landscape atau sebaliknya.
- Banyak halaman diprefetch oleh `FlatList`.

Karena SVG mushaf 604 halaman bersifat statis, proses berat tersebut sebaiknya dilakukan satu kali di pipeline, bukan di device user.

## Masalah Yang Ingin Diselesaikan

1. Rendering mushaf terasa berat karena mobile masih melakukan parsing dan cropping SVG.
2. Perubahan orientasi sering lag karena render/layout/cache terjadi bersamaan.
3. Aplikasi bergantung langsung pada GitHub raw sebagai sumber asset runtime.
4. Layout untuk bookmark/highlight dihitung di device, padahal hasilnya statis.
5. Offline download masih perlu memproses asset setelah download.

## Tujuan

1. Menyediakan CDN/static asset yang berisi SVG mushaf siap render.
2. Menyediakan layout JSON siap pakai untuk bookmark, tap ayat, dan highlight.
3. Mengurangi CPU work di mobile app.
4. Mempercepat first render halaman mushaf.
5. Membuat sumber asset lebih stabil dan bisa kita versioning.
6. Menyiapkan pondasi untuk offline download yang lebih cepat dan konsisten.

## Non-Tujuan

1. Tidak membuat API dinamis yang memproses SVG setiap request.
2. Tidak mengubah sumber kebenaran teks Al-Quran.
3. Tidak mengganti seluruh UI mushaf di mobile pada fase awal.
4. Tidak menghilangkan local cache di aplikasi.
5. Tidak membangun sistem admin kompleks untuk asset mushaf.

## Target Pengguna

1. Pengguna aplikasi Ashiil yang membaca Quran mode mushaf.
2. Pengguna yang sering swipe halaman.
3. Pengguna yang memakai offline download.
4. Pengguna perangkat low-end yang sensitif terhadap CPU/rendering.

## Target Arsitektur

```txt
MushafDatabase Raw SVG
        |
        v
Local/CI Preprocessing Script
        |
        |-- ready SVG per halaman
        |-- layout JSON per halaman
        |-- manifest JSON
        v
CDN / Static Hosting
        |
        v
Mobile App
```

Server/CDN hanya bertugas mengirim file statis. Tidak ada proses crop, parse, generate layout, atau optimize di server saat request user.

## Struktur Output CDN

Contoh struktur versi pertama:

```txt
quran-mushaf/
  v1/
    manifest.json
    pages/
      001.svg
      002.svg
      ...
      604.svg
    layouts/
      001.json
      002.json
      ...
      604.json
```

Contoh URL:

```txt
https://cdn.ashiil.app/quran-mushaf/v1/manifest.json
https://cdn.ashiil.app/quran-mushaf/v1/pages/001.svg
https://cdn.ashiil.app/quran-mushaf/v1/layouts/001.json
```

## Format Manifest

`manifest.json` harus menyediakan metadata versi asset.

Contoh:

```json
{
  "version": "v1",
  "source": {
    "name": "MushafDatabase-Ligature-Based-SVG",
    "url": "https://github.com/mushafdatabase/MushafDatabase-Ligature-Based-SVG",
    "svgVersion": "SVG V1.0"
  },
  "pages": 604,
  "basePath": "quran-mushaf/v1",
  "paths": {
    "pageSvg": "pages/{page}.svg",
    "layout": "layouts/{page}.json"
  },
  "pageFormat": {
    "padding": 3,
    "min": 1,
    "max": 604
  },
  "generatedAt": "2026-06-12T00:00:00.000Z"
}
```

## Format Layout JSON

Setiap halaman punya layout JSON untuk kebutuhan interaksi.

Contoh:

```json
{
  "page": 1,
  "contentViewBox": {
    "x": 14,
    "y": 74,
    "width": 354,
    "height": 415
  },
  "sectionHeaderBoxes": [
    {
      "chapterId": 1,
      "lineNumber": 1,
      "x": 90,
      "y": 100,
      "width": 200,
      "height": 28
    }
  ],
  "verseBoxes": [
    {
      "verseKey": "1:1",
      "lineNumber": 2,
      "x": 115,
      "y": 140,
      "width": 160,
      "height": 26
    }
  ]
}
```

Catatan:

- `verseBoxes` tetap per ayat per baris.
- Jika satu ayat muncul di beberapa baris, maka satu `verseKey` boleh punya beberapa box.
- Koordinat harus mengikuti `contentViewBox` SVG final agar overlay mobile akurat.

## Format Ready SVG

Ready SVG adalah SVG yang sudah disiapkan untuk langsung dirender di mobile.

Kriteria:

- `viewBox` sudah memakai `contentViewBox` final.
- `preserveAspectRatio` sudah sesuai kebutuhan mobile.
- BOM sudah dibersihkan.
- Elemen yang tidak perlu boleh dihapus jika aman.
- Ukuran file dioptimalkan.
- Metadata `data-surah`, `data-aya`, dan `data-line-number` boleh tetap dipertahankan untuk debugging, tapi mobile tidak boleh bergantung lagi pada parsing metadata tersebut jika layout JSON tersedia.

## Crop Policy

Crop tidak boleh memakai angka fixed global seperti "potong 20px dari atas" atau "ambil area x tertentu untuk semua halaman". Setiap halaman bisa punya komposisi berbeda, misalnya halaman awal surah, halaman dengan bismillah, halaman dengan header surah, atau halaman akhir mushaf.

Crop harus berbasis isi SVG.

Sumber area crop:

- Semua `verseBoxes` dari teks ayat dan tanda ayat.
- Semua `sectionHeaderBoxes` dari header surah.
- Line bismillah jika ada.
- Elemen dekoratif mushaf yang memang harus tampil di halaman.

Algoritma dasar:

1. Parse semua elemen penting dari raw SVG.
2. Hitung bounding box setiap elemen.
3. Ambil union rect dari semua bounding box penting.
4. Tambahkan padding kecil agar teks tidak terlalu mepet.
5. Gunakan hasilnya sebagai `contentViewBox`.
6. Generate ready SVG dengan `viewBox = contentViewBox`.
7. Simpan layout JSON dengan koordinat yang cocok terhadap ready SVG tersebut.

Rekomendasi padding awal:

```json
{
  "x": 1.6,
  "y": 1.6,
  "width": 3.2,
  "height": 3.2
}
```

Padding ini mengikuti pendekatan yang saat ini sudah dipakai di mobile untuk `parseMushafContentViewBox`. Nilainya boleh disesuaikan setelah visual QA, tapi harus menjadi bagian dari versi asset. Jika padding berubah, publish sebagai versi baru seperti `/v2`.

Kriteria hasil crop:

- Semua teks ayat terlihat penuh.
- Header surah tidak terpotong.
- Bismillah tidak terpotong.
- Tanda ayat tidak terpotong.
- Tidak ada whitespace besar yang tidak diperlukan.
- Overlay bookmark dan tap ayat tetap akurat.
- Halaman 1 sampai 604 konsisten secara visual.

Hal yang tidak perlu dicrop:

- Area kosong besar di luar teks mushaf.
- Metadata nonvisual.
- Elemen yang tidak tampil atau tidak dibutuhkan render.

Validasi wajib:

- Render sample halaman sebelum publish.
- Compare raw SVG dan ready SVG secara visual.
- Pastikan halaman dengan awal surah tidak kehilangan header.
- Pastikan halaman dengan bismillah tidak kehilangan bismillah.
- Pastikan halaman 604 tidak kehilangan ayat terakhir.
- Pastikan `verseBoxes` masih berada di dalam `contentViewBox`.

Sample halaman minimal untuk validasi crop:

- 001: halaman pembuka.
- 002: awal Al-Baqarah.
- 022: pergantian juz awal.
- 255: halaman tengah mushaf.
- 582: area juz 30.
- 604: halaman akhir mushaf.

Kesimpulan: crop perlu dijelaskan di PRD, tetapi bukan sebagai ukuran fixed. Crop harus data-driven dari isi SVG agar aman untuk semua halaman.

## Functional Requirements

### FR1: Build Script

Pipeline harus menyediakan script untuk menghasilkan semua asset.

Command target:

```txt
npm run build:mushaf-assets
```

Output:

```txt
dist/quran-mushaf/v1/manifest.json
dist/quran-mushaf/v1/pages/001.svg
dist/quran-mushaf/v1/layouts/001.json
```

### FR2: Download Raw SVG

Script harus bisa mengambil 604 raw SVG dari sumber MushafDatabase.

Requirements:

- Mendukung retry.
- Mendukung cache raw SVG lokal.
- Tidak download ulang jika file raw sudah ada dan valid.
- Menolak build jika ada halaman yang gagal.

### FR3: Parse Layout

Script harus menghasilkan layout JSON dari raw SVG.

Data minimal:

- `page`
- `contentViewBox`
- `verseBoxes`
- `sectionHeaderBoxes`

Logic parsing boleh mengadaptasi fungsi yang saat ini ada di `mushafSvg.ts`:

- `parseMushafVerseBoxes`
- `parseMushafContentViewBox`
- `parseMushafSvgLayout`
- `parseMushafSurahHeaderBoxes`

### FR4: Generate Ready SVG

Script harus menghasilkan SVG final siap render.

Requirements:

- Memakai `contentViewBox` sebagai root `viewBox`.
- Mengatur `preserveAspectRatio`.
- Menjaga SVG tetap valid.
- Output file name memakai format 3 digit: `001.svg` sampai `604.svg`.

### FR5: Optimize SVG

Pipeline harus mengoptimalkan SVG tanpa merusak koordinat layout.

Important:

- Optimizer tidak boleh mengubah coordinate system secara agresif.
- Optimizer tidak boleh menghapus path yang dibutuhkan render.
- Optimizer tidak boleh mengubah bentuk teks.
- Optimizer tidak boleh membuat overlay layout menjadi meleset.

Jika memakai SVGO, konfigurasi harus konservatif.

### FR6: Generate Manifest

Pipeline harus menghasilkan `manifest.json`.

Manifest dipakai mobile untuk:

- Mengetahui versi asset.
- Menentukan path file.
- Validasi jumlah halaman.
- Future compatibility.

### FR7: Validate Output

Pipeline harus melakukan validasi sebelum publish.

Minimal checks:

- Total SVG = 604.
- Total layout JSON = 604.
- Semua page number lengkap dari 1 sampai 604.
- Setiap layout punya `contentViewBox`.
- Setiap layout punya `verseBoxes`.
- Tidak ada JSON invalid.
- Tidak ada SVG kosong.
- File size reasonable.

### FR8: Publish Static Asset

Pipeline harus punya mekanisme upload ke target static hosting/CDN.

Target awal bisa salah satu:

- Cloudflare R2 + Cloudflare CDN.
- AWS S3 + CloudFront.
- Supabase Storage.
- Server Nginx sendiri.
- Vercel/Netlify static hosting untuk fase awal.

### FR9: Mobile App Integration

Mobile app harus mengambil asset dari CDN kita.

Perubahan utama:

- Ganti `REMOTE_MUSHAF_SVG_BASE_URL`.
- Tambahkan remote layout base URL.
- `fetchMushafSvgLayout` harus mencoba fetch layout JSON dari CDN sebelum fallback parse SVG.
- Tetap gunakan local cache.
- Fallback ke raw GitHub boleh dipertahankan sementara untuk safety.

### FR10: Versioning

Asset harus dipublish dalam folder versi:

```txt
quran-mushaf/v1
quran-mushaf/v2
```

Mobile app harus bisa pin ke versi tertentu.

Aturan:

- Jangan overwrite asset versi lama setelah production release.
- Jika ada perubahan parsing/crop/layout, publish versi baru.
- `manifest.json` versi lama tetap tersedia.

## Non-Functional Requirements

### Performance

Target:

- Mobile tidak perlu parse SVG untuk halaman yang layout JSON-nya tersedia.
- First render halaman dari CDN harus lebih cepat dibanding raw SVG + parse lokal.
- Rotate portrait/landscape harus berkurang jank-nya karena layout sudah siap.

### Reliability

Target:

- CDN uptime tinggi.
- App tetap bisa membaca cache lokal saat offline.
- Jika CDN gagal, app punya fallback.

### Compatibility

Target:

- Asset bisa dipakai di iOS dan Android.
- Koordinat layout kompatibel dengan overlay React Native SVG.
- Format JSON stabil.

### Maintainability

Target:

- Pipeline bisa dijalankan ulang secara deterministik.
- Output bisa dibandingkan antar versi.
- Source, generated time, dan versi tercatat jelas di manifest.

## Mobile App Changes

### Current Runtime

```txt
fetch raw SVG
parse SVG
build contentViewBox
build ready SVG
cache ready SVG
render
```

### Target Runtime

```txt
fetch ready SVG from CDN
fetch layout JSON from CDN
cache both locally
render
```

Fallback:

```txt
if CDN layout unavailable:
  parse layout from SVG locally
```

## Suggested Mobile Config

Tambahkan config constants:

```ts
export const MUSHAF_CDN_BASE_URL =
  "https://cdn.ashiil.app/quran-mushaf/v1";

export const MUSHAF_CDN_PAGE_SVG_PATH = "pages/{page}.svg";
export const MUSHAF_CDN_LAYOUT_PATH = "layouts/{page}.json";
```

Helper:

```ts
const pageToCdnSvgUri = (page: number) =>
  `${MUSHAF_CDN_BASE_URL}/pages/${page.toString().padStart(3, "0")}.svg`;

const pageToCdnLayoutUri = (page: number) =>
  `${MUSHAF_CDN_BASE_URL}/layouts/${page.toString().padStart(3, "0")}.json`;
```

## Suggested Repository Structure

Folder `cdn-quran` bisa dibuat seperti ini:

```txt
cdn-quran/
  README.md
  package.json
  scripts/
    build-mushaf-assets.ts
    validate-mushaf-assets.ts
    publish-mushaf-assets.ts
  src/
    mushaf-parser.ts
    mushaf-builder.ts
    manifest.ts
  raw/
    SVG V1.0/
      001.svg
  dist/
    quran-mushaf/
      v1/
        manifest.json
        pages/
        layouts/
  docs/
    PRD.md
```

Untuk awal, PRD ini bisa tetap diletakkan di root folder:

```txt
cdn-quran/PRD.md
```

## Milestones

### Milestone 1: Local Asset Builder

Deliverables:

- Script download raw SVG.
- Script parse layout.
- Script generate ready SVG.
- Output untuk 604 halaman.
- Validasi output lokal.

Acceptance:

- `dist/quran-mushaf/v1` berisi 604 SVG dan 604 JSON.
- Semua file valid.
- Halaman 1, 2, 604 bisa dirender manual.

### Milestone 2: CDN Publish

Deliverables:

- Pilih target hosting/CDN.
- Upload output `v1`.
- URL publik tersedia.
- Cache headers dikonfigurasi.

Acceptance:

- `manifest.json` bisa dibuka dari browser.
- `pages/001.svg` bisa dibuka dari browser.
- `layouts/001.json` bisa dibuka dari browser.

### Milestone 3: Mobile Integration

Deliverables:

- Mobile fetch ready SVG dari CDN.
- Mobile fetch layout JSON dari CDN.
- Local cache tetap berjalan.
- Fallback parse lokal tetap ada.

Acceptance:

- Mushaf page render normal.
- Bookmark highlight tetap akurat.
- Tap ayat tetap akurat.
- Offline cache tetap berjalan.

### Milestone 4: Performance Pass

Deliverables:

- Ukur perbedaan first render sebelum/sesudah.
- Reduce parse work di mobile.
- Optimize rotate path.

Acceptance:

- Rotate portrait/landscape lebih halus.
- Tidak ada regression visual.
- Tidak ada regression bookmark/tap.

## Testing Plan

### Pipeline Tests

- Validate jumlah file.
- Validate JSON schema.
- Validate SVG tidak kosong.
- Validate page numbers lengkap.
- Validate `verseBoxes` memiliki `verseKey`.
- Validate `contentViewBox` finite dan positive.

### Visual QA

Ambil sample halaman:

- 001
- 002
- 022
- 255
- 582
- 604

Periksa:

- Teks mushaf tidak terpotong.
- Header surah tetap benar.
- Bismillah tetap terlihat.
- Ayat terakhir halaman tidak terpotong.
- Overlay bookmark berada di posisi benar.

### Mobile QA

Test cases:

- Buka halaman 1.
- Swipe ke halaman 2.
- Bookmark ayat.
- Tap ayat.
- Rotate portrait ke landscape.
- Rotate landscape ke portrait.
- Download offline juz.
- Buka ulang app dalam kondisi offline.

## CDN Cache Strategy

Untuk asset versioned seperti `/v1`, cache bisa dibuat panjang.

Recommended headers:

```txt
Cache-Control: public, max-age=31536000, immutable
```

Untuk `manifest.json`, ada dua opsi:

1. Jika manifest berada dalam folder versi (`/v1/manifest.json`), boleh cache panjang.
2. Jika manifest dipakai untuk latest version (`/manifest.json`), cache pendek.

Rekomendasi awal:

- `/quran-mushaf/v1/**`: cache panjang.
- `/quran-mushaf/latest.json`: cache pendek jika nanti dibutuhkan.

## Fallback Strategy

Mobile app sebaiknya punya fallback bertahap:

1. Memory cache.
2. Local filesystem cache.
3. CDN ready SVG/layout.
4. Raw GitHub SVG + local parse sebagai fallback sementara.

Setelah CDN stabil, fallback raw GitHub bisa dipertimbangkan untuk dihapus atau tetap dipertahankan sebagai disaster fallback.

## Risks

### Risk 1: Overlay Bookmark Meleset

Penyebab:

- SVG optimizer mengubah coordinate system.
- Layout JSON tidak cocok dengan ready SVG final.

Mitigasi:

- Generate layout dan ready SVG dari source yang sama.
- Jangan pakai optimizer agresif.
- Visual QA sample halaman.

### Risk 2: File CDN Tidak Lengkap

Penyebab:

- Upload gagal sebagian.
- Build gagal diam-diam.

Mitigasi:

- Validate 604 SVG dan 604 JSON sebelum publish.
- Publish ke folder staging dulu.
- Jangan switch mobile ke versi baru sebelum validasi selesai.

### Risk 3: Breaking Change Format JSON

Penyebab:

- Mobile app lama membaca format baru.

Mitigasi:

- Version folder.
- Tambahkan `schemaVersion` jika format berkembang.

### Risk 4: SVG Render Tetap Berat

Penyebab:

- SVG path memang kompleks.
- React Native SVG rendering tetap mahal.

Mitigasi:

- Preprocessing tetap membantu CPU parse/crop.
- Lanjutkan optimasi mobile: pause prefetch saat rotate, jangan remount list penuh, dan tunda bitmap capture.
- Pertimbangkan pre-render PNG/WebP per halaman sebagai opsi masa depan.

## Open Questions

1. CDN/static hosting apa yang akan dipakai pertama?
2. Domain final asset apa?
3. Apakah warna tema tetap diubah di mobile, atau ingin generate varian SVG per theme?
4. Apakah raw SVG source akan disimpan di repo atau hanya cache lokal build?
5. Apakah publish akan manual dulu atau langsung via CI?

## Recommendation

Implementasi terbaik untuk fase awal:

1. Buat pipeline lokal di folder `cdn-quran`.
2. Generate `ready SVG + layout JSON + manifest`.
3. Upload manual dulu ke static hosting/CDN.
4. Integrasikan mobile dengan fallback ke logic lama.
5. Setelah stabil, pindahkan publish ke CI.

Pendekatan ini minim risiko karena tidak langsung menghapus logic lama di aplikasi. Kita bisa membandingkan hasil CDN dengan hasil runtime sekarang sebelum full rollout.

## Success Metrics

1. Mobile tidak perlu parse layout SVG untuk halaman yang tersedia di CDN.
2. First render halaman mushaf lebih cepat.
3. Rotate portrait/landscape terasa lebih stabil.
4. Bookmark/highlight tetap presisi.
5. Offline download lebih cepat karena asset sudah siap pakai.
6. Tidak ada dependency runtime langsung ke GitHub raw untuk path utama.
