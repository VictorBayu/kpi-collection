# Catatan Sistem KPI Collection

Penjelasan cara kerja tiap menu yang sebelumnya tampil di layar, dipindahkan ke sini supaya tampilan lebih bersih.
Tanda … menandai bagian yang di layar diisi angka atau nama secara dinamis.

Yang tetap tampil di layar: pesan error, peringatan data (syarat gagal, kolom belum diatur, dsb.), status kosong, status proses, dan aturan isian yang mencegah kesalahan.

## Analitik — Dashboard

- Deskripsi tiap diagram kosong secara bawaan; bisa diisi di Pengaturan Diagram bila ingin ditampilkan.
- **Tren skor:** garis = skor rata-rata nasional, batang merah = jumlah karyawan di bawah KPI 3. Arahnya lebih penting daripada angka satu bulan.
- **Komposisi per jabatan:** proporsi pencapaian dalam persen, supaya jabatan besar dan kecil dibandingkan tingkat masalahnya, bukan ukurannya.
- **Prioritas pemulihan cabang / Cabang perlu perhatian:** skor rata-rata terendah dari cabang berisi tiga karyawan atau lebih. Panah hijau berarti peringkatnya membaik sejak bulan lalu.
- **Cabang terbaik:** yang pantas ditiru; yang turun tajam justru paling perlu ditanyai.
- **Kekuatan indikator:** garis putus-putus adalah ambang KPI 3. Indikator yang jatuh di dalamnya lemah secara menyeluruh, bukan cuma di satu cabang.
- **Persebaran skor:** warna batang menunjukkan asal karyawan per area atau per cabang; arahkan kursor untuk rinciannya.
- **Insentif per orang dibanding skor:** satu titik satu cabang. Titik di kiri-atas (insentif tinggi, skor di bawah ambang) paling perlu ditanyakan.
- **Evaluasi collector:** tingkat nasional dibandingkan per area; pilih area untuk turun ke cabang. Rasio dihitung dari total, bukan rata-rata rasio, supaya cabang kecil tidak berbobot sama.
- Heatmap: jingga = di bawah acuan, nila = di atas; baris diurutkan dari yang terlemah; sel pudar = kurang dari 3 orang.
- Funnel LKH: dari kontrak yang ditugaskan sampai pembayaran setelah kunjungan, bulan berjalan. Konversi: kolom paling jingga adalah tahap yang bocor.
- Sebaran collector: kotak = 50% collector di tengah, garis tebal = median, tiap titik = satu orang. Kotak tinggi berarti hasil tidak merata.
- Kuadran: garis pembagi memisahkan empat kelompok tindakan; ukuran gelembung mengikuti Pengaturan Diagram.
- **Rincian insentif:** insentif penyelesaian tampil sebagai estimasi dan tidak masuk Dibayarkan sampai pengajuan PIC disetujui HO. Baris lama dari Excel tidak punya rincian reguler/reward/penalty; hilang sendiri setelah periode itu dihitung ulang dari API.

## Analitik — Prioritas Cabang

- **Fungsi menu:** Seluruh cabang diurutkan dari skor KPI rata-rata terendah, lengkap dengan jumlah karyawan di bawah KPI 3 — untuk menyusun urutan intervensi.
- Skor rata-rata dihitung dari total skor tertimbang tiap karyawan. Peringkat tetap mengikuti skor terendah walau urutan tabel diganti. Cabang dengan kurang dari tiga karyawan ditandai “data tipis”.

## Arsip Data Mentah (Rekon EOM)

- **Fungsi menu:** Data mentah dari API hanya menyimpan snapshot HARI INI — begitu bulan berganti, data bulan lalu hilang. Unggah rekon data EOM (akhir bulan) di sini supaya periode itu tetap bisa dihitung ulang nanti kalau ada rumus indikator yang diperbaiki.
- Isi template dengan data mentah akhir bulan (dari sistem sumber, mis. CONFINS), lalu unggah di sini. Header kolom harus persis seperti template.
- Langsung dijalankan untuk periode ini setelah rekon data EOM diterbitkan.
- Hanya satu batch bisa aktif ("Aktif") per periode.

## CRUD Kolom API

- **Fungsi menu:** Menentukan kolom mana yang diambil saat cron menarik data dari API, dan mana yang ditawarkan saat menyusun rumus indikator.
- Kolom inti dibuat bersama sistem dan tidak bisa dihapus. Hanya kolom bertanda “Ditarik: ya” yang diambil saat cron berjalan.
- Kolom inti: nama dan jenisnya dikunci, dan tidak bisa dihapus. Bila tidak dipakai lagi, hilangkan centang Aktif (sembunyikan dari rumus) atau Ditarik (berhenti diambil dari API).
- Kolom turunan tidak pernah diambil dari API — nilainya dihitung sesudah data masuk, lewat menu Kolom Turunan.

## CRUD Kolom RPK

- **Fungsi menu:** Mengatur kolom di lembar Rencana Penanganan Kontrak, isi pilihannya, dan kontrak mana yang muncul. Letaknya di menu Setting. Perubahan berlaku saat cabang memuat ulang halaman.
- **Tab Kolom** memuat tiga asal kolom:
  - **LOC:** semua kolom hasil tarikan LOC terjadwal, tidak ada tarikan tambahan. Termasuk kolom inti yang tidak terdaftar di CRUD Kolom API, mis. Model. Kolom Turunan (mis. reward insentif) tidak ditawarkan di mana pun di RPK karena bukan dari API.
  - **Isian cabang:** tipe Daftar tanggal otomatis, Daftar pilihan, Teks, Angka, Rupiah, atau Tanggal, dan bisa ditandai wajib. Daftar tanggal berganti sendiri tiap bulan; mulainya tanggal 1 atau hari ini, sampai akhir bulan berjalan atau akhir bulan depan.
  - **Rumus:** ditulis seperti di Google Sheets, mis. `IF([ovd_days] > 30; "Prioritas"; "Pantau")`. Kode kolom di dalam kurung siku, teks di dalam tanda petik, pemisah titik koma atau koma, desimal memakai titik. Boleh menyebut kolom LOC yang tidak ditampilkan, isian cabang, dan rumus lain. Bila bahannya kosong, hasilnya kosong; bila gagal dihitung tampil #GALAT.
- Fungsi rumus: IF, IFS, IFERROR, AND, OR, NOT, ISBLANK, SUM, AVERAGE, MIN, MAX, ROUND, ABS, TODAY, DATE, DAY, MONTH, YEAR, EOMONTH, CONCAT, LEFT, RIGHT, UPPER, LEN.
- **Susunan per RPK:** tampil, urutan, wajib, dan kolom beku diatur sendiri untuk tiap RPK (mis. Front dan End). Nama, tipe, lebar, isi pilihan, dan rumus kolom dipakai bersama. Bila isi pilihannya harus berbeda, buat dua kolom isian dan tampilkan masing-masing di satu RPK.
  - Kolom baru tampil di RPK yang sedang dibuka; RPK lain dicentang di formulirnya. RPK baru meniru susunan RPK pertama.
  - Tersimpan di `rpk_kelompok.tata` (migrasi v59). Menyembunyikan kolom tidak menghapus isiannya.
- Urutan diubah dengan menyeret baris atau tombol panah. Agreement No selalu pertama dan tidak bisa dihapus.
- **Bekukan kolom sampai:** kolom pertama sampai yang dipilih tetap diam saat lembar digeser ke samping (0–10 kolom, bawaan 1). Yang dihitung hanya kolom yang tampil. Kolom beku dibatasi 60% lebar layar, jadi di HP jumlahnya bisa lebih sedikit.
- Menghapus kolom isian tidak menghapus isian yang tersimpan. Kolom yang dipakai rumus tidak bisa dihapus sebelum rumusnya diubah.
- **Tab Kontrak yang muncul:** dibagi per RPK, mis. Front dan End. Tiap RPK punya nama, daftar jabatan BCH, dan aturan sendiri dari kolom LOC yang digabung dengan “dan” atau “atau”. Jumlah kontraknya langsung dihitung sebelum disimpan. RPK bisa ditambah dan dihapus, minimal tersisa satu.
  - Satu jabatan boleh masuk beberapa RPK dan melihat gabungannya, mis. BCH FE di Front dan End. Jabatan BCH yang belum masuk RPK mana pun lembarnya kosong dan diperingatkan di tab ini.
  - Bawaan migrasi v58: Front (BCH F, BCH FE) memakai aturan yang berlaku saat itu. End (BCH ME, BCH FE) memuat bucket selain Current, 1-30, dan 31-60, tanpa OD Movement Bukan SA. Jabatan MIX mengikuti pasangannya.
  - Menghapus atau mengubah RPK tidak menghapus isian cabang.
  - Tersimpan di `rpk_kelompok`. Sebelum migrasi v58 dijalankan, aturan lama di `rpk_setting` berlaku untuk semua BCH.
- **Tab Potensi:** satu aturan rekap potensi untuk semua RPK, dari kolom LOC maupun isian cabang (kolom rumus tidak bisa). Diterapkan ke kontrak tiap RPK; yang dihitung hanya yang lolos syarat dan tanggalnya terisi, dan jumlahnya ditampilkan per RPK. Syarat atas kolom yang disembunyikan di suatu RPK membuat RPK itu tidak punya potensi.
  - Selalu dikelompokkan per cabang dan RPK; bisa ditambah kolom lain, maksimal 5. Kolom LOC dengan lebih dari 50 isi berbeda (mis. nama nasabah) ditolak supaya rekapnya tidak kembali menjadi daftar kontrak.
  - Nilai: jumlah kontrak selalu ada; kolom angka lain dijumlahkan. Bawaan sebelum diatur: tanpa syarat, kelompok Product, nilai OSP Harian (`saldo_pokok_harian`).
  - Kontrak yang masuk dua RPK dihitung di keduanya. Kolom isian yang dipakai aturan potensi tidak bisa dihapus.
  - Tersimpan di `rpk_kelompok.potensi` (migrasi v60), disalin sama ke tiap RPK; RPK baru ikut aturan yang sama.
- **API potensi untuk sistem luar:** `GET /api/eksternal/potensi` dengan header `Authorization: Bearer <POTENSI_API_KEY>`. Satu baris per tanggal, cabang, RPK, dan kelompoknya, tanpa nomor kontrak. Mengubah pengelompokan atau nilai di tab Potensi mengubah nama medannya.
  - Parameter (semua opsional): `rpk`, `cabang`, `dari`, `sampai` (YYYY-MM-DD), `posisi` (tanggal simpanan, atau `terakhir`). Tanpa `posisi`, dihitung dari data saat itu. Tiap pemanggilan tercatat di audit log (`rpk_potensi.api`).
- **Simpanan harian potensi:** jadwal Vercel `rpk-potensi` di `vercel.json`, tiap hari 18.00 WIB, memanggil `/api/cron/rpk-potensi` dengan `CRON_SECRET`. Disimpan di `rpk_potensi` selama 180 hari; dijalankan ulang di hari yang sama menggantikan yang lama.
  - Bila `POTENSI_KIRIM_URL` (https) diisi, rekapnya sekaligus dikirim lewat POST, dengan `POTENSI_KIRIM_KEY` sebagai Bearer bila diisi. Bila kiriman gagal, simpanannya tetap ada dan jadwalnya tercatat gagal; tidak dikirim ulang otomatis.
- **Label pada Daftar pilihan:** centang Kelompokkan dengan label. Dua kolom dari Excel (Label, Keterangan) bisa langsung ditempel; label kosong mengikuti label di atasnya. Yang tersimpan di isian hanya pilihannya, jadi satu pilihan hanya boleh punya satu label. Pencarian di daftar dan di filter juga mengenali nama label.
- **Tab Riwayat:** kolom isian yang riwayat hariannya disimpan (kolom isian baru otomatis ikut), kolom rumus yang hasilnya disimpan (kolom rumus baru juga otomatis ikut), kolom LOC yang ikut disimpan nilainya pada hari itu (maksimal 20), dan lama simpan (3, 6, 12, atau 24 bulan; bawaan 12).
  - Satu kontrak satu catatan per hari, berisi keadaan terakhir hari itu; diubah lagi di hari yang sama menimpa catatannya. Hari tanpa perubahan tidak menambah catatan. Tersimpan di `rpk_riwayat` (migrasi v61), sekitar 250 byte per catatan ditambah panjang Kronologis.
  - Kolom rumus: yang disimpan hasilnya saat isian kontrak itu terakhir disimpan pada hari itu, jadi tidak berubah walau rumus atau data LOC-nya kemudian berganti. Catatan sebelum fitur ini (1 Januari 2027) tidak punya hasil rumus; di Posisi tanggal hasilnya dihitung dari isian saat itu dan data LOC saat ini. Rumus yang galat tidak disimpan.
  - Mematikan kolom berlaku untuk simpanan berikutnya. Yang melewati lama simpan dihapus oleh jadwal harian `rpk-potensi`, yang sekaligus menyusulkan isian yang belum punya catatan.
  - Isian sebelum v61 menjadi satu catatan awal pada tanggal terakhir diubahnya; perubahan sebelum itu tidak pernah tersimpan.
- **Tab Flagging & View:** warna header kolom rumus (berlaku di lembar cabang dan Nasional; warna tulisannya menyesuaikan sendiri supaya terbaca), batas Probability Default (bawaan 50%), dan nilai ODM1 untuk penanda Plan Penanganan (bawaan Stay dan Flow). Tersimpan di `rpk_setting.tampilan` (migrasi v62); sebelum migrasi dijalankan, lembar memakai bawaan.
- **Tab Akses nasional:** daftar NIK yang boleh melihat RPK semua cabang, apa pun peran dan jabatannya. Menunya muncul setelah NIK itu login ulang; pencabutan langsung berlaku.

## Create Indicator

- **Fungsi menu:** Susun rumus indikator dari kolom data API, uji atas data mentah sungguhan, lalu daftarkan ke jabatan dan produk yang dinilai.
- Salin tabel ini ke pendaftaran lain pada indikator yang sama — isi yang sudah ada di sana akan ditimpa. Setelah disalin, tiap pendaftaran tetap bisa diedit sendiri-sendiri.
- Pencapaian mentah dikali faktor ini sebelum dicocokkan ke target/pita — pakai kalau jabatan ini juga menghandle produk lain, jadi porsi kerjanya di sini cuma sebagian (mis. 50 untuk yang menghandle 2 produk). 100 = diakui penuh, tidak mengubah apa pun.
- Indikator ini dihitung dan disimpan, tapi tidak dinilai dan tidak membayar apa pun. Gunanya semata supaya angkanya bisa dibaca sebagai syarat atau pemilih pita oleh indikator berperan Nominal bersyarat — misalnya jumlah kontrak atau rupiah bahan kerja. Tidak ada yang perlu diisi di sini.
- Nominal datar: cair penuh bila semua syarat di bawah lolos, nol bila ada satu saja yang gagal. Besarnya tidak mengikuti skor, melainkan diambil dari pita rupiah.
- Kosong berarti tidak ada yang menahan — nominalnya selalu cair.
- Batas bawah termasuk, batas atas tidak — pita “≥ 100.000.000” berarti 100 JT pas ikut masuk.
- Nilai efeknya mengikuti hasil hitungan indikator ini, bukan nilai tetap: tiap 1 satuan hasil hitung … nominal insentif sebesar angka di bawah — dikalikan langsung, bukan dijumlah sekali saja.
- Efek … hanya berlaku bila semua syarat lolos — mis. "SR TT 1 ≥ 90". Satu saja gagal, efeknya 0 dan alasannya tercatat. Kosong berarti selalu berlaku. Indikator syarat harus terdaftar untuk jabatan dan produk yang sama; bila angkanya tidak ada, syarat dianggap gagal.
- Untuk … yang nominalnya bertingkat menurut suatu nilai — mis. total bahan kerja. Bila pita diisi, nilai efek per satuan di atas diabaikan : besarnya diambil dari pita (setelah semua syarat lolos), lalu … insentif dasar. Kosongkan pita untuk memakai nilai efek per satuan seperti biasa.
- Poin di sini adalah nomor tier itu sendiri (1, 2, 3, …), bukan skor. Tier hasil pita ini disilang grading cabang untuk mencari nominal di halaman Tabel Tier Insentif.
- Isi Bobot KPI kalau indikator ini ikut skor KPI, Bobot insentif kalau ikut skor insentif reguler — boleh salah satu, boleh dua-duanya dengan angka berbeda. Yang dikosongkan berarti tidak ikut skema itu.
- Target diambil otomatis dari menu Target Tier saat dihitung: periode, kelompok produk (MIX/R2/R4), dan cabang karyawan (jatuh ke area bila baris cabang tidak ada). Standard: lolos ambang tier aktif → skor = tier itu, tidak lolos → 1. Rasio: skor = tier tertinggi (t5→t1) yang sudah terlampaui, minimal 1 (kelimanya wajib terisi). Delq makin kecil makin baik; Coll makin besar makin baik. Cabang yang targetnya rasio dinilai dengan rumus indikator ini; cabang yang targetnya amount (mis. sebagian cabang R4) dinilai dengan indikator pada pilihan "Rumus untuk cabang bertarget amount" — bila belum dipilih, cabang itu tidak bisa dinilai dan ditandai.
- Pita menggantikan tiga ambang di bawah kalau diisi — cocok untuk target bertingkat lebih dari tiga. Kosongkan pita untuk memakai tiga ambang biasa.
- dihitung dari atas ke bawah, persis seperti terbaca
- Indikator hanya dihitung untuk pasangan yang terdaftar di sini. Bobot KPI dan bobot insentif berdiri sendiri — kosongkan salah satu bila indikator ini tidak ikut skema tersebut.
- Kolom yang bisa dipakai Kolom rumus berasal dari CRUD Kolom API dan Kolom Turunan. Kolom baru terisi pada tarikan berikutnya.
- Angka yang dipakai uji “Uji rumus” membaca data mentah hasil tarikan terakhir — periksa isinya di Sample Data API atau status tarikan di Data API.
- tanpa syarat = seluruh baris milik orang itu
- Tanpa pengaturan ini, seluruh baris yang lolos syarat diakui 100%. Pakai bila tiap nilai diakui berbeda — mis. BTC 50%, Lunas 80%.
- Nilai yang tidak didaftarkan di sini diakui 0%.
- Nominal per grading: grading diambil dari Grading Cabang sesuai produk pendaftaran. Pita “Semua” menjadi cadangan bila grading PIC tidak punya pita yang cocok; PIC yang cabangnya belum digrading hanya bisa mendapat nominal dari pita “Semua”.
- Syarat kelayakan: bila satu saja tidak terpenuhi atau datanya belum ada, nominal ditahan (Rp 0) dan alasannya dicatat di rincian PIC.

## Dasbor Karyawan

- **Fungsi menu:** Pencapaian KPI dan perkiraan insentif Anda pada periode terpilih.
- Gabungan seluruh anggota, final menunggu tutup buku
- Indikator yang gagal di banyak orang biasanya soal proses atau target, bukan soal orang per orang.
- Diurutkan dari rata-rata terendah supaya yang tertinggal terlihat lebih dulu.
- Butuh rincian per orang? Buka Tim saya untuk melihat seluruh indikator tiap anggota.
- Ada angka yang menurut Anda keliru? Ajukan koreksi lewat menu Request. Sertakan nomor kontrak atau nama debitur agar tim data bisa menelusuri barisnya.

## Dasbor Tim

- **Fungsi menu:** Ringkasan pencapaian tim Anda pada periode …. Hanya memuat orang yang boleh Anda lihat.
- Delapan anggota dengan skor terendah pada indikator yang paling banyak dinilai. Semakin ke tepi semakin baik; lekukan ke dalam menandai indikator yang tertinggal.
- Berapa orang berada di tiap rentang skor.
- Rata-rata beberapa periode terakhir.
- Diurutkan dari rata-rata terendah — ini yang paling berdampak bila dibenahi.
- Anggota dengan skor terendah, beserta indikator yang paling menahannya.
- Ingin melihat rincian per orang? Buka Tim saya.

## Data API

- **Fungsi menu:** Data mentah ditarik berkala dari API collection, lalu diolah jadi angka KPI periode berjalan. Penimpaan bersifat semua-atau-tidak.
- Log penarikan terjadwal dan manual. Riwayat dipangkas sendiri, hanya 50 terbaru yang disimpan.
- Paket Vercel Hobby hanya mengizinkan cron harian, jadi jadwalnya dipasang di layanan luar. Arahkan cron-job.org ke alamat berikut tiap jam, dengan CRON_SECRET yang sama seperti di Environment Variables:
- Bila durasi tarikan melebihi 300 detik, nyalakan Fluid Compute di pengaturan project Vercel atau pecah penarikan bertahap.
- **Ruang Neon (batas 1.024 MB):** pemakai terbesar adalah data LOC, Rekon Data EOM (sekitar 150 MB per bulan), dan LKH (sekitar 60 MB per bulan). Setiap kolom turunan menulis ulang seluruh baris LOC, jadi sesudahnya ruang bekasnya dibersihkan otomatis supaya dipakai ulang. Bila tarikan gagal dengan pesan “project size limit”, ruangnya habis dan data tarikan terakhir tetap dipakai.
- **Tab LKH:** jadwal di `/api/cron/tarik-lkh?token=CRON_SECRET`.
- **Tab WO:** dipakai Insentif Penyelesaian skema D. Mapping kolom sama dengan LOC. Jadwal di `/api/cron/tarik-wo?token=CRON_SECRET`.

## Data KPI

- **Fungsi menu:** Pilih cabang untuk melihat pencapaian tiap karyawan. Karyawan dengan skor terendah tampil paling atas.
- — tidak dinilai dan tidak dibayar

## Data Pendukung

- **Fungsi menu:** Data tambahan yang digabung ke data API lewat agreement_no. Baris yang dinonaktifkan berhenti dipakai perhitungan.
- Nomor kontrak yang sudah ada diperbarui, bukan digandakan.
- “Masih aktif” = baris yang isinya belum ditimpa unggahan berikutnya.

## Data Penyelesaian

- **Fungsi menu:** Bahan insentif penyelesaian Tarik & Lunas. Unggah RAL, Biaya, dan Litigasi per periode; sistem menyaring sesuai ketentuan dan menggabungkannya lewat Agreement No.
- **Kelompok di Tarif & Pengaturan** disusun menurut akibatnya bagi kontrak, dan berlaku untuk semua periode:
  - **Syarat:** hanya data yang dipilih yang dihitung.
  - **Pengecualian:** kontraknya tidak dibayar. Klaim asuransi dan potong funding selalu berlaku.
  - **Penyesuaian nominal:** tetap dibayar, nominalnya berubah.
  - **Penanda:** tetap dibayar, hanya ditandai untuk dicek.
- **Rincian pengaturan data:**
  - Start Date RAL: mulai sekian hari sebelum tanggal 1 (bawaan 17, 0–90) s.d. akhir bulan periode; dipakai RAL terbaru per kontrak.
  - Status Biaya yang dihitung (bawaan Finish dan Submit) dan Tipe Litigasi yang dihitung (bawaan Biaya dan Budget). Pilihannya berasal dari berkas yang diunggah, masing-masing minimal satu.
  - Litigasi yang mengurangi menentukan tipe mana yang masuk nominal biaya untuk faktor biaya; “Semua tipe” = semua tipe yang dipilih di atas.
  - Kartu RAL, Biaya, dan Litigasi langsung mengikuti pengaturan. Nominal insentif baru berubah setelah Hitung ulang atau tarikan LOC/WO berikutnya; yang sudah diajukan tidak berubah.
- Kolom Vendor Name di daftar Nama collector diambil dari berkas RAL, untuk membantu mengenali collector eksternal. Tanda "—" berarti kosong di RAL.
- Penerima ditentukan dari collector di RAL. Namanya dicocokkan ke Pengguna & Akses dan ke API karyawan (ejaannya sering lebih dekat ke RAL), tanpa melihat tanda baca. Pemetaan manual diingat untuk periode berikutnya.
- **Nama yang dipakai beberapa karyawan** dipastikan per kontrak lewat Collection Group di RAL. Cabang dari API karyawan didahulukan karena mengikuti rotasi. Bila tetap tidak pasti, dipakai pemetaan manual. Nama yang hanya dimiliki satu karyawan tetap miliknya walau RAL-nya dari cabang lain.
- “Mirip” hanya usulan ejaan, tidak dibayar sebelum diklik Pakai. Bila satu kontrak punya RAL internal lalu RAL eksternal, karyawan di RAL internal yang diperhitungkan.
- **Yang dihitung Tarik:** OD Movement Tarik, atau unit yang sudah Inventory (OD Movement, status kontrak INV, atau status asset Inventory), dengan syarat Tanggal Tarik jatuh di tanggal 1 s.d. akhir bulan periode.
- **Yang dihitung Lunas:** OD Movement Lunas dengan status kontrak sesuai pengaturan (RRD/EXP). Pelunasan bertanggal sebelum tanggal 1 periode tidak dihitung; tanggalnya mengikuti periode secara otomatis (“Tanggal pelunasan mulai”: Awal bulan). Bila pelunasan bulan sebelumnya perlu ikut dibayar, pilih Tanggal tetap di Tarif & Pengaturan.
- **Alasan tidak berhak** di Hasil insentif bisa diklik untuk menampilkan kontraknya di tabel; klik lagi atau tanda × untuk melepas. Satu kontrak bisa punya lebih dari satu alasan, jadi jumlah semua alasan bisa melebihi jumlah kontrak.
- **Klaim asuransi (E.2h):** kontrak yang kolom Tgl Klaim Asuransi-nya terisi di LOC tidak berhak insentif.
- **Potong funding (E.2i):** kontrak tidak berhak bila unit yang sama (Customer ID + Nomor Rangka + Nomor Mesin) muncul lagi sebagai kontrak lain yang Tanggal Cair-nya di periode perhitungan. Rangka dan mesin dicocokkan tanpa melihat urutan, karena API mengisi keduanya terbalik pada kontrak baru. Bila hanya salah satu nomor yang sama, kontrak tetap dihitung dan diberi catatan untuk dicek.
- **Cek SP percepatan (E.2c):** batas OVD-nya diatur di Tarif & Pengaturan › Penanda (bawaan 15 hari, isi 0 untuk mematikan tanda, maksimal 31). Perubahan langsung berlaku di semua layar dan semua periode tanpa hitung ulang. Kontrak Tarik/Lunas skema B yang OVD awal bulannya di bawah batas itu tetap dihitung dan bisa diajukan, tetapi ditandai “cek SP percepatan”. Bukti SP percepatan belum ada di sistem; pengecekannya memakai laporan tiket dari cabang. Tandanya ada di layar PIC, Persetujuan Insentif, Hasil insentif, Tracing, dan ekspor Excel, lengkap dengan saringannya di Persetujuan dan Hasil insentif.
- Hitung ulang setelah data atau pemetaan nama berubah. Bulan yang sudah lewat hanya bisa dihitung ulang setelah data EOM-nya diterbitkan di Arsip Data Mentah; kontrak WO-nya memakai data hitungan terakhir saat bulan itu masih berjalan.
- **Tarif:** Lunas = persen × nilai pelunasan (Cash In), dibatasi maksimal. Tarik = nominal per unit.
- **Pengaturan:** porsi RAL internal berlaku bila RAL terakhir eksternal (sementara 50%, menunggu management). Tambahan PD dari Collection Score, skema B & C, per kontrak. Faktor biaya mulai OVD 121 sesuai SE dan selalu untuk WO: insentif dikali persentase menurut total biaya selain mobilisasi (E.2d). Pelunasan khusus dikali rasio Cash In ÷ OSP (E.2j). Biaya pihak ketiga menggugurkan insentif (E.2k). Status kontrak pelunasan (E.2e).
- Pilihan di pengaturan berasal dari data: status kontrak dan tipe pelunasan dari LOC dan LOC WO, jenis biaya dari kolom Reason unggahan Biaya yang aktif. Satu jenis biaya hanya bisa masuk salah satu: Biaya yang tidak mengurangi (mis. Mobilisasi, nominalnya tidak masuk faktor biaya) atau biaya pihak ketiga (kontraknya tidak dibayar).

### Range tanggal pembayaran

- Pembayaran tengah bulan diatur di tab Tarif & Pengaturan, per periode. Satu bulan bisa punya beberapa range yang tidak bertumpuk, mis. 1–20 lalu 21–25. Tanpa range, semuanya diajukan di akhir bulan.
- Tanggal yang dipakai: Tarik = Tanggal Tarik, Lunas = Tanggal Value Terakhir Bulan Ini. Kontrak di luar range tidak ikut diajukan dan ditampilkan sebagai info di layar HO.
- **PIC memilih kontrak** yang diajukan. Tiap tahap hanya memuat kontrak yang tanggalnya di dalam range; kontrak lain ada di tab Akhir bulan. Awalnya semua tercentang.
- Kontrak yang tidak dipilih di tengah bulan pindah ke akhir bulan. Kontrak yang tidak dipilih di akhir bulan tidak dibayarkan untuk periode itu, kecuali HO mengembalikan pengajuannya. HO melihat daftar yang tidak dipilih.
- Tahap tengah bulan memakai tarif dasar (pita terendah). Progresif dihitung setelah data EOM terbit, dari seluruh kontrak sebulan.
- **Akhir bulan** otomatis: kontrak yang belum diajukan dibayar penuh, kontrak yang sudah disetujui di tengah bulan dibayar kekurangannya saja. Kontrak yang ditolak HO di tengah bulan tetap ditolak, kecuali HO membatalkannya di pengajuan akhir bulan.
- Insentif penyelesaian bulan berjalan dihitung ulang otomatis setiap tarikan LOC atau WO (terjadwal maupun manual), jadi tahap terbuka sendiri pada tarikan pertama sesudah tanggal akhirnya. Tombol Hitung ulang tetap dipakai setelah mengubah tarif, pengaturan, atau pemetaan nama.
- Pengajuan satu tahap terbuka setelah tanggal akhirnya lewat dan Hitung ulang dijalankan, lalu ditutup saat data EOM terbit. Tahap yang tidak sempat diajukan ikut akhir bulan.
- Pengajuan akhir bulan baru bisa dikirim bila semua pengajuan tahap sebelumnya sudah diputuskan HO.
- Range yang sudah ada pengajuannya terkunci.
- Bila kontrak yang sudah disetujui ternyata gugur atau mengecil di akhir bulan, selisihnya ditandai sebagai kelebihan bayar dan tidak dipotong otomatis.

### Pengajuan dan persetujuan

- Alur per PIC per tahap pembayaran: Estimasi → Diajukan (oleh PIC) → Disetujui (oleh Approval HO) → Dibayar (oleh Approval HO).
- **PIC mengajukan** insentifnya sendiri dari Dasbor saya. Untuk akhir bulan, tombol Ajukan ke HO terbuka setelah data EOM periode itu diterbitkan di Rekon Data EOM dan admin menjalankan Hitung ulang sesudahnya. Pengingat muncul di Dasbor saya dan Progres harian.
- Sejak diajukan, angka PIC itu terkunci. Hitung ulang tetap berjalan untuk PIC lain.
- Kolom Kontrak dan Insentif pada tabel Persetujuan tetap terlihat saat tabel digeser; halaman dibagi per pengajuan (10/25/50).
- Tabel Persetujuan Insentif menampilkan kontrak per pengajuan: tipe, tanggal (Tarik = Tanggal Tarik, Lunas = bayar terakhir), Cash In, Outstanding Principal, OVD, RAL, dan perhitungannya. Persetujuan tetap per pengajuan; saringan tipe menampilkan pengajuan yang memuat tipe itu beserta seluruh kontraknya.
- Pelunasan khusus: insentif × (Cash In ÷ Outstanding Principal), maksimal 100%.
- **Approval HO** memeriksa di menu Persetujuan Insentif. Kontrak yang bermasalah bisa ditolak satu per satu (wajib alasan); insentif PIC itu dihitung ulang karena jumlah progresifnya berubah. Menyetujui berarti semua kontrak yang tidak ditolak dianggap sah.
- **Centang per kontrak:** HO mencentang kontrak yang disetujui, atau centang di baris PIC untuk memilih semua kontraknya. Awalnya tidak ada yang tercentang. Bila hanya sebagian kontrak seorang PIC yang dicentang, sisanya diputuskan satu per satu saat klik Setujui: **Tolak** (wajib alasan, tidak dibayar) atau **Tunda ke akhir bulan** (hanya tahap tengah bulan). Pengajuan akhir bulan yang memuat penolakan dihitung ulang dulu, lalu disetujui setelah total barunya diperiksa.
- **Kembalikan** (wajib alasan) mengirim pengajuan ke PIC untuk diajukan lagi. Bisa dilakukan sampai sebelum Dibayar.
- **Dibayar** final. Nominal masuk Dibayarkan di Dashboard sejak Disetujui.
- Hak menyetujui mengikuti menu Persetujuan Insentif di Peran & Menu (role bawaan alur ini: Approval HO). Admin (superadmin) juga bisa memutuskan. Tidak ada yang bisa menyetujui insentifnya sendiri.
- Setiap keputusan mencatat penggunanya sebagai NIK - NAMA: tampil di kolom Disetujui oleh, kartu insentif PIC, keputusan per kontrak, dan Riwayat.

### Tampilan per PIC (Data KPI, KPI Harian, Dasbor saya, Tracing KPI)

- Insentif penyelesaian: kontrak yang sudah Tarik atau Lunas atas nama PIC, lengkap dengan langkah hitung dan keputusan HO.
- RAL aktif, belum ada realisasi: RAL terakhir kontrak itu berstatus Active atas nama PIC, tetapi kontraknya belum Tarik atau Lunas.

## Grading Cabang

- **Fungsi menu:** Grading cabang (Large/Medium/Small) per produk, dipakai jabatan bermekanisme “tabel tier” — disilang dengan tier orangnya untuk menentukan nominal di Tabel Tier Insentif.
- Format mengikuti daftar kolom sistem: urutan kolom di Excel bebas, dan kolom baru di template otomatis dikenali.
- Default tier per bucket di template Target Tier.
- Baris berlaku sejak periode yang dipilih dan seterusnya, sampai ada baris lebih baru yang menggantikannya — tidak ada tanggal berakhir. Untuk mengubah grading yang sudah ada, tambahkan baris baru dengan periode yang lebih baru; baris lama tetap disimpan supaya insentif periode lampau tidak ikut berubah.

## KPI Harian (admin)

- **Fungsi menu:** Progres berjalan bulan ini, dihitung langsung dari data API.
- **Fungsi menu:** Progres berjalan bulan ini. Pilih cabang untuk melihat posisi tiap karyawan dan proyeksi insentifnya.

## KPI Harian (karyawan)

- **Fungsi menu:** Posisi berjalan bulan ini dari data API — bukan angka final. Halaman KPI biasa tetap menampilkan hasil yang sudah ditutup.
- Diurutkan dari skor terendah — yang paling perlu dibantu di atas.

## Kartu Reward (Data KPI, KPI Harian)

- Tiap kartu memuat poin-poin yang menentukannya: syarat kelayakan dan penentu besar nominal.

## Kolom Turunan

- **Fungsi menu:** Kolom hasil olahan dari kolom lain — termasuk kolom data pendukung. Dihitung ulang otomatis tiap tarikan API.
- Tiap baris data dicocokkan ke band setiap sumbu tabel, lalu nilai sel kombinasinya ditulis ke kolom ini. Baris yang tidak cocok di salah satu sumbu bernilai 0. Versi tabel dipilih otomatis menurut periode berjalan. Sumbu, band, dan nilai sel diatur di menu Tabel Parameter.
- Aturan olahan yang ikut dihitung setiap data API masuk.

## Laporan Indikator

- **Fungsi menu:** Per periode (bulan berlaku): indikator yang terdaftar di tiap jabatan·produk beserta perannya (Reguler, Reward, Penalty, dll.), bobot KPI, bobot insentif, faktor pengakuan, dan statusnya — dibaca langsung dari Create Indicator.

## Login

- Data KPI diterbitkan tim data setiap awal bulan. Pantau progres harian, lihat perhitungan insentif secara transparan, dan ajukan koreksi langsung dari aplikasi.
- Gunakan Nomor Induk Karyawan (NIK) dan password kepegawaian Anda.
- Panel kiri punya tombol KPI, Insentif, dan Rencana kontrak. Gambar dan tanggalnya ilustrasi tetap, bukan data; halaman ini tidak membaca database. Di layar selebar 900px ke bawah panelnya disembunyikan.

## Master Cabang API

- Kode BranchID yang dipakai API collection, dipetakan ke nama cabang internal. Hanya cabang berstatus aktif yang ikut ditarik tiap jam.
- Nama cabang sebaiknya sama persis dengan yang dipakai di data pengguna, supaya baris KPI dari API tergabung dengan data cabang yang sudah ada.
- Satu baris per cabang, dipisah koma. Kolom ketiga (area) boleh dikosongkan. Kode yang sudah terdaftar akan diperbarui, bukan digandakan — jadi aman menempelkan ulang seluruh daftar.
- Lihat hasil tarikan dan riwayatnya di Data API, atau contoh isi datanya di Sample Data API.

## Master Hierarki

- **Fungsi menu:** Menentukan siapa boleh melihat KPI siapa. Atasan hanya melihat jabatan yang ada di bawahnya pada rantai, dan hanya dalam cabang/area sendiri.
- Masukkan NIK atasan, lalu NIK orang yang seharusnya dia lihat. Kosongkan NIK kedua untuk melihat seluruh daftar beserta yang tersembunyi.
- Seret kartu untuk mengubah urutan. Nomor 1 adalah atasan langsung. Atasan bernomor besar boleh melihat KPI semua yang bernomor lebih kecil.
- Contoh membaca rantai: FC TT R2 → BCS TT → BCH F → BCH FE → ACH → BM → AM. BCH F melihat KPI FC TT R2 dan BCS TT, tapi tidak melihat BCH FE ke atas.
- Rantai atasan menentukan siapa yang boleh melihat KPI pemegang jabatan ini.
- dari atasan langsung ke paling atas
- Urutan menentukan susunan diagram. Tanda “se-area” membuat pemegang level itu melihat seluruh cabang dalam areanya, bukan satu cabang saja.
- Tab Diagram: klik satu jabatan untuk melihat jalur atasannya. Tab Diagnosa: periksa kenapa seseorang terlihat atau tidak.

## Master Menu

- **Fungsi menu:** Mengaktifkan atau menonaktifkan menu, memindahkan submenu ke menu lain, serta mengganti nama menu dan submenu. Bisa juga menambah menu (dropdown) baru dan mengatur urutannya.
- Perubahan berlaku untuk semua pengguna setelah disimpan, tanpa login ulang.
- Menu yang dinonaktifkan hilang dari navigasi dan halamannya tertutup, termasuk lewat alamat langsung dan untuk admin. Data, penarikan terjadwal, dan perhitungannya tetap berjalan. Menonaktifkan sebuah menu ikut menutup semua submenunya.
- Memindahkan atau mengganti nama tidak mengubah hak akses. Hak akses tetap diatur di Peran & Hak Akses.
- Nama baru dipakai di navigasi, remah halaman, judul halaman, dan Peran & Hak Akses.
- Master Menu tidak bisa dinonaktifkan supaya pengaturan ini selalu bisa dibuka. Menu buatan sendiri hanya bisa dihapus bila sudah kosong.

## Master Produk

- **Fungsi menu:** Menentukan produk apa yang ditangani tiap jabatan. Jabatan MIX menangani lebih dari satu produk, dan menerima indikator kedua produknya.
- Kode produk dipakai untuk mencocokkan indikator dengan jabatan.
- Klik kode produk untuk menyalakan atau mematikannya — tersimpan langsung.
- Kode dipakai mencocokkan indikator; nama hanya untuk tampilan.

## Pagu Insentif

- Nominal maksimal per jabatan dan produk. Nominal yang dibayarkan = (skor insentif ÷ pembagi) × pagu, dan nol bila skor di bawah minimal.
- Nominalnya datang dari indikator yang perannya disetel Nominal bersyarat di Create Indicator : cair penuh bila semua syarat lolos, nol bila ada yang gagal. Tidak ada pagu, skor minimal, maupun pembagi yang perlu diisi di sini karena besarnya tidak mengikuti skor.
- Nominal = skor ÷ pembagi × pagu menurut grading cabang. Pagu tiap kelas (Large/Medium/Small) diisi di Tabel Tier Insentif sebagai baris tier 1. Cair bila skor mencapai skor minimal.
- Nominalnya dicari dari Tabel Tier Insentif berdasar tier (dari indikator berperan "Penentu tier") dan kelas cabang orangnya. Tanpa indikator penentu tier, semua orang dianggap tier 1 — cukup isi tier 1 per kelas cabang. Nominal baru cair bila skor total mencapai skor minimal di atas.
- Contoh: skor … penuh menghasilkan …; skor … menghasilkan ….
- Bobot insentif tiap indikator diatur di Create Indicator. Perubahan pagu baru berlaku pada penghitungan berikutnya.

## Pengaturan Diagram

- **Fungsi menu:** Atur sumbu, ukuran, judul, dan tampilan diagram Dashboard tanpa mengubah kode. Rumus tiap ukuran tetap dikunci di katalog.
- Diagram bersumbu terkunci hanya bisa diubah judul, deskripsi, dan tampil/sembunyinya.
- Heatmap mode indikator: kolom = indikator KPI jabatan terpilih, diurutkan dari yang paling banyak dinilai; warna dibanding ambang KPI 3.
- Corong: urutan tahap tetap dari luas ke sempit. Ubin angka di bawahnya mengikuti kolom diagram Funnel LKH Detail Area.

## Pengaturan Kebijakan

- Aturan reward & penalty persen dipakai mesin insentif saat menghitung, mis. penalty jabatan MIX. Dampak dihitung dari hasil hitung terakhir. Perubahan aturan berlaku pada penghitungan berikutnya (tarikan terjadwal atau Hitung ulang di Data API).
- KPI per produk = jumlah skor terbobot × 100 ÷ maksimal(100, jumlah bobot yang bernilai), khusus indikator berperan KPI. Efek = jumlah nominal dasar semua produk PIC itu × persen.

## Pengguna & Akses

- **Fungsi menu:** Kelola akun login, penempatan jabatan, dan pantau seberapa sering tiap akun dipakai.
- Unduh contoh berkasnya dulu supaya susunan kolomnya pasti cocok. Berkas hasil Ekspor Excel di atas juga bisa langsung diunggah ulang di sini -- kolomnya sudah cocok, jadi berguna untuk memperbarui banyak akun sekaligus (mis. ubah kolom AKTIF jadi "Tidak" untuk beberapa NIK, lalu unggah ulang berkas yang sama).
- **Tarik dari API:** menggabungkan API Karyawan (`employee-assignments`) dengan Collection Group (`getAllListCollectionGroup`). NIK yang belum terdaftar ditambahkan dengan status “Belum ada login”; admin memilihnya lalu klik Aktifkan login. Akun yang sudah ada tidak diubah.
- Jabatan panjang dari API diterjemahkan ke kode, mis. FIELD COLLECTION SA R2 → FC SA R2. Cabang dan area didapat dari `kode_cg` → BranchID → master cabang. `role_code` di API adalah kode kelompok BCH atasannya, bukan jabatan orangnya, jadi hanya disimpan.
- NIK yang bukan 8 digit dilewati (akun penampung, mis. 472 UJUNGBATU RECOVERY). Bila satu NIK punya dua penugasan, dipakai yang terbaru. Data lengkapnya ada di tabel `karyawan_api`, tanpa employee_assignment_id dan employee_id.
- Jadwal otomatis: `/api/cron/tarik-karyawan?token=CRON_SECRET`. Alamat kedua API bisa diubah di Source API.
- Lengkapi formulir untuk membuat kredensial akun dan hak akses.
- Menentukan KPI siapa saja yang bisa dilihat
- Ketentuan akses: peran menentukan menu yang tampil. Yang menentukan KPI siapa saja yang bisa dilihat adalah jabatan — diatur lewat rantai hierarki di menu Master Hierarki.
- “Akses 30h” menghitung berapa kali akun membuka halaman dalam 30 hari terakhir, bukan sekadar login. Akun dengan akses di bawah 3 ditandai “Jarang”.

## Peran & Menu

- **Fungsi menu:** Menentukan menu apa saja yang terlihat untuk tiap peran. Peran bawaan tidak bisa dihapus, tapi hak menunya tetap boleh diatur.
- Peran bertanda bawaan dipakai aturan hierarki dan mesin hitung, jadi kodenya dikunci.
- Klik nama peran di kepala kolom untuk mengubah hak menunya.
- Peran bawaan: kode tidak bisa diubah dan tidak bisa dihapus, karena aturan hierarki dan mesin hitung bersandar padanya.
- Kode dipakai di database dan tidak bisa diubah setelah disimpan. Gunakan huruf kecil tanpa spasi, mis. manajemen_ho.
- Centang menu yang dapat diakses pemegang peran ini saat login.
- Hak menu menentukan tautan navigasi yang tampil sekaligus halaman yang boleh dibuka.

## Performance Review & Regularity

- **Insentif BTC (SE Rev 26 skema A):** semua kontrak dengan overdue saldo awal 1–210 hari (E.1a). Total = dasar + progresif. Angkanya proyeksi dari tarikan API terakhir, hanya untuk periode berjalan, dan belum masuk Dibayarkan.
- Dasar per kontrak ditentukan PD (Collection Score di bawah atau mulai 60%), Outstanding Principal, dan angsuran yang dibayar. Bayar 1 dan 1,5 = nominal tetap; bayar 2 ke atas = nominal × jumlah angsuran penuh. Berlaku untuk BTC maupun Partial (membayar minimal 1 angsuran tetapi OD Movement-nya bukan BTC).
- Angsuran yang dibayar = kenaikan angsuran ke- sejak awal bulan, ditambah 0,5 bila prepaid minimal setengah angsuran. Kontrak Lunas, Lunas Pokok, dan Tarik dihitung di Insentif Penyelesaian.
- Progresif hanya kontrak BTC R2, per bucket: +15.000 atau +25.000 untuk semua kontrak BTC di bucket yang ambangnya tercapai (1-30: 30/40, 31-60: 5/8, 61-90: 2/4, 91+: 2/4).
- Tampil di tab Insentif BTC (Performance Review), kartu Insentif BTC di Data KPI, KPI Harian, Progres Harian, dan Dasbor saya, serta sebagai estimasi di Rincian insentif Dashboard Analitik.
- Penerimanya staf PIC di LOC (nik_staff).
- **Syarat LKH (E.1c):** PIC handling harus menginput LKH kontrak itu pada tanggal bayar sampai H+2. Tanggal bayar = Tanggal Value pertama atau terakhir bulan ini; tanggal input = tanggal upload LKH. Yang belum input tetapi batasnya belum lewat berstatus menunggu; yang lewat H+2 tidak dibayar. Keduanya tidak menambah jumlah kontrak progresif. LKH dari PIC lain tidak dihitung.
- OTONG = KPI < 3, HUNTER = 3–3,99, CHAMPION = ≥ 4. “Bulan ke” menghitung bulan berturut-turut di kategori yang sama.
- TT (Tagihan Turun) = kontrak bucket awal bulan Current. SA = bucket 1-30 dan 31-60.
- TT Visit: % kontrak Current yang sudah dikunjungi (aktivitas bertipe Visit), target 90%. TT Interaksi: % yang sudah bertemu debitur, pasangan, atau keluarga, target 75%.
- SA Visit: target 25% (minggu 1–2), 20% (minggu 3–4). SA Interaksi: target 20% (minggu 1–2), 17,5% (minggu 3–4).
- Persentase kumulatif sejak tanggal 1 s.d. akhir minggu. Merah = di bawah target pada minggu yang sudah selesai; abu-abu = minggu berjalan. Klik angka untuk rinciannya.
- Penalty per target tidak tercapai: 0,15 (minggu 1–2) atau 0,10 (minggu 3–4); bobot 50% bila memegang TT dan SA. Total maksimal 1,00 dan nantinya mengurangi KPI akhir.

## Rencana Penanganan Kontrak (RPK)

- **Fungsi menu:** Rencana cabang untuk tiap kontrak: tanggal janji bayar, plan penyelesaian, kuadran bulan ini, dan kronologis.
- **Yang mengisi:** peran Atasan dengan jabatan BCH (BCH F, BCH FE, BCH ME, termasuk MIX), hanya untuk cabangnya di Pengguna & Akses. Selain itu, menu hanya muncul untuk admin dan NIK di Akses nasional (CRUD Kolom RPK), yang hanya bisa membaca. Centang RPK di Peran & Menu tidak menentukan hak ini.
- Satu rencana per kontrak per bulan, dipakai bersama semua BCH di cabang itu. Arahkan kursor ke nomor baris untuk melihat pengubah terakhir. Isian BCH lain muncul paling lambat satu menit.
- Bulan baru dimulai dengan lembar kosong; rencana bulan lama tetap tersimpan di `rpk_isian`.
- Kontraknya mengikuti tarikan LOC terakhir dan aturan RPK untuk jabatan BCH itu di CRUD Kolom RPK. BCH dengan lebih dari satu RPK bisa memilih Front, End, atau semuanya; admin dan NIK nasional juga, baik di Nasional maupun Per cabang.
- **Gabungan RPK (Semua RPK):** memuat kolom dari semua RPK yang dibuka, dengan urutan dan kolom beku RPK pertama. Kolom wajib dan status lengkap tiap kontrak mengikuti RPK kontrak itu. Sel isian yang bukan milik RPK kontraknya diarsir dan tidak bisa diisi.
- Kontrak yang tidak lagi memenuhi aturan (mis. sudah Lunas) hilang dari lembar, tetapi rencananya tetap tersimpan.
- Isian tersimpan otomatis per sel. Bila koneksi putus, isiannya ditahan di layar dan dikirim ulang.
- **Pengisian bersamaan:** tiap kontrak punya baris sendiri, jadi antar cabang tidak bisa saling menimpa. Dua BCH di cabang yang sama boleh mengisi kontrak yang sama di kolom berbeda; bila selnya persis sama, yang terakhir disimpan yang berlaku. Selama tarikan LOC mengganti data, simpanan menunggu sebentar lalu tetap masuk.
- **Nasional:** gabungan rencana semua cabang untuk admin dan NIK di Akses nasional. Bagian Kontrak memuat isian per kontrak, 100 baris per halaman, dengan filter dan urutan per kolom dari database. Bagian Progres cabang memuat jumlah kontrak, yang sudah diisi, dan yang lengkap; klik nama cabang untuk melihat isinya. Kolom rumus juga bisa difilter dan diurutkan; karena dihitung di aplikasi, filternya lebih lambat daripada kolom biasa bila kontrak yang dihitung banyak (mis. status Semua kontrak). Cari di semua kolom tidak mencakup kolom rumus. Data dimuat ulang lewat tombol panah melingkar.
- **Potensi (Nasional › Potensi):** rekap isian per cabang dengan tanggal ke samping, menurut aturan potensi. Pilihan Semua menampilkan semua RPK dengan kolom RPK; bisa juga per RPK. Unduhan Excel mengikuti pilihan itu. Mengikuti data LOC saat dibuka, jadi kontrak yang sudah keluar dari RPK (mis. Lunas) tidak lagi dihitung. Pilih Posisi untuk melihat simpanan harian. Cabang tanpa potensi tidak muncul.
- **Posisi tanggal (Nasional):** semua kontrak tetap muncul; kolom isian cabang berisi isian terakhir dari tanggal 1 sampai tanggal yang dipilih, dan kosong bila sampai tanggal itu belum diisi. Bisa juga untuk bulan sebelumnya. Daftar kontraknya mengikuti data LOC saat ini, ditambah kontrak yang pernah diisi tetapi sekarang sudah keluar dari RPK atau hilang dari LOC. Kolom isian yang tidak disimpan di tab Riwayat disembunyikan; kolom LOC yang tidak ikut disimpan memakai data LOC saat ini. Kolom rumus memakai hasil yang tersimpan bila ada; selain itu dihitung ulang.
- **Jumlah Update (Nasional):** bisa difilter dan diurutkan; klik angkanya untuk melihat perubahan per hari. Satu update = pengisian oleh orang yang sama tanpa jeda 10 menit, karena simpan otomatis berjalan tiap sel. Menyimpan nilai yang sama tidak dihitung. Isian sebelum v61 dihitung satu.
- **Isi sekaligus (cabang):** mengisi nilai yang sama ke semua kontrak hasil filter. Bawaannya hanya mengisi yang kosong; menimpa harus dipilih. Bisa dibatalkan dengan Urungkan atau Ctrl+Z.
- **Kolom (cabang):** memilih kolom yang tampil, diingat di perangkat itu saja. Agreement No selalu tampil. Filter, status lengkap, dan Excel tetap memakai semua kolom.
- **Unduh Excel:** berisi baris yang sedang tampil sesuai filter, pencarian, urutan, dan RPK yang dipilih, ditambah status pengisian, pengubah terakhir, dan waktunya (jam Jakarta). Di Nasional, semua halaman ikut terunduh, bukan hanya halaman yang terlihat, dan unduhannya tercatat di audit log (`rpk_nasional.unduh`). Di Progres cabang, yang diunduh tabel progresnya. Bila tarikan LOC mengganti data saat berkas nasional disusun, unduhan dihentikan dan perlu diulang.
- Nomor baris hijau = semua kolom wajib terisi; kuning = baru sebagian, dan sel yang kurang ikut kuning.
- **Filter:** tombol di kepala kolom untuk mengurutkan, memilih nilai, dan rentang angka/tanggal. Filter beberapa kolom digabung. Baris yang sedang diisi tidak ikut tersaring sampai filternya diubah.
- **Penanda di header (lembar cabang):** ikon berisi jumlah isian yang perlu dicek muncul sendiri di Tanggal Penanganan dan Plan Penanganan, dan hilang bila tidak ada. Arahkan kursor atau klik untuk melihat kategorinya; klik kategori menyaring kontraknya dan melepas filter lain. Sel yang masuk kategori bersudut kuning. Sesudah isian diperbaiki, angkanya langsung berkurang, tetapi barisnya baru hilang setelah chip penanda diklik (saring ulang).
  - **Tanggal Penanganan** (`i_tanggal_janji_bayar`): dibandingkan dengan Tanggal Bayar Akhir Lalu (`tgl_value_akhir_lalu`, Tanggal Value Terakhir Bulan Lalu) dan Jatuh Tempo Harian (`due_date_harian`), hanya angka tanggalnya di bulan berjalan. Acuannya yang paling dekat dengan isian; bila sama dekat, Tanggal Bayar Akhir Lalu. Isian yang sama dengan salah satunya tidak ditandai, dan satu kontrak hanya masuk satu kategori.
  - **Plan Penanganan** (`i_realisasi`): hanya isian Bayar 1. Kategori pertama Probability Default minimal batasnya; kategori kedua di bawah batas dan ODM1 termasuk nilai yang dipilih. Probability Default (`collectionscore`) berupa rentang, mis. 60% - <70%, dan yang dipakai batas bawahnya. Kontrak yang Probability Default-nya kosong tidak ditandai.
  - Dihitung di browser dari data lembar yang sudah dimuat, tanpa permintaan tambahan ke server. Tidak ada di tampilan Nasional.
- **Papan ketik:** panah, Tab, Enter/F2 mengubah, Esc batal, Delete mengosongkan, Shift+panah memilih banyak sel, Ctrl+C/Ctrl+V (juga dari Excel dan Google Sheets), Ctrl+D isi ke bawah, Ctrl+Z/Ctrl+Y. Titik di sudut sel bisa ditarik untuk mengisi ke bawah. Shift+Enter membuat baris baru di Kronologis.

## Report Bulanan

- **Fungsi menu:** Baris hasil hitung bersumber API per periode: unduh sebagai Excel atau hapus. Baris dari impor Excel tidak ikut dihitung maupun dihapus di sini.

## Request / Helpdesk

- **Fungsi menu:** admin ? "Pusat penanganan kendala sistem dan permohonan koreksi data KPI. Tiket yang belum disentuh muncul paling atas." : "Ajukan koreksi kalau ada angka yang tidak sesuai catatan Anda. Rata-rata dijawab dalam 2 hari kerja.
- Catatan ini tampil permanen di kartu ringkasan tiket milik pemohon.
- Laporkan angka yang tidak sesuai, data yang tidak muncul, atau kendala akses aplikasi.
- Semakin spesifik, semakin cepat tim data menemukan barisnya.
- Penanganan: request rata-rata dijawab tim data dalam 2 hari kerja. Pantau perkembangannya di halaman ini — tiket dengan pembaruan ditandai titik biru.
- Pantau perkembangan dan balasan tim data langsung di halaman Request — tiket dengan pembaruan ditandai titik biru.

## Riwayat Unggahan

- **Fungsi menu:** Setiap unggahan tersimpan lengkap dengan berkas aslinya selama 24 bulan.

## Sample Data API

- **Fungsi menu:** Contoh baris dari tarikan terakhir, kolom terkurasi. Untuk memeriksa status dan riwayat penarikannya, lihat Data API.

## Source API

- **Fungsi menu:** Membuat dan mengubah sumber data API tanpa mengubah kode, lalu menjadwalkannya di cron-job.org dengan alamat yang disediakan.
- **Membuat sumber baru:** isi alamat → Uji → pilih field nomor kontrak dan field yang diambil → Simpan → Tarik sekarang untuk memastikan → salin alamat cron ke cron-job.org (metode GET).
- Uji membaca satu halaman dari satu cabang. Angka “cocok dengan LOC” menunjukkan apakah nomor kontraknya dikenali; bila 0, field kuncinya kemungkinan salah atau formatnya berbeda.
- Tiap sumber punya token sendiri di alamat cron-nya. Ganti token membuat alamat lama tidak berlaku, jadi jadwal di cron-job.org harus diperbarui.
- Satu baris per nomor kontrak. Bila API mengirim beberapa baris untuk kontrak yang sama, yang dipakai baris terakhir dan jumlahnya dicatat di riwayat.
- Tarikan bersifat semua-atau-tidak: bila satu cabang gagal atau API mengembalikan data kosong, data lama dipertahankan.
- Field yang dilepas berhenti ditarik, tetapi kolomnya tetap ada. Jenis kolom yang sudah dibuat diubah di CRUD Kolom API.
- Kolomnya langsung bisa dipakai di Create Indicator. Angka KPI-nya baru berubah pada hitung ulang berikutnya (tarikan LOC terjadwal).
- **API bawaan (LOC, LOC WO, LKH, Karyawan, Collection Group):** hanya alamatnya yang bisa diubah, karena susunan kolomnya dipakai langsung oleh perhitungan. Jadwalnya memakai CRON_SECRET.
- Nilai header rahasia tidak pernah ditampilkan lagi setelah disimpan.

## Sumber Data

- **Fungsi menu:** Daftar sumber yang boleh dipakai untuk kalkulasi indikator. Sumber tambahan otomatis digabung ke data utama melalui nomor kontrak — satu baris per kontrak.
- Kosong = sama dengan nama kunci gabung.
- Pakai titik untuk yang bersarang, mis. result.rows.
- Kosongkan bila API-nya terbuka. Nilai di sini ikut terkirim pada setiap permintaan.
- Jenis API: endpoint ditarik berkala lalu digabung ke data utama lewat kunci gabung. Jenis unggah: tabel diisi dari berkas Excel lewat menu Data Pendukung.
- Setelah sumber didaftarkan, tambahkan kolomnya di CRUD Kolom API dengan memilih sumber itu, lalu pilih sumbernya saat membuat indikator di Create Indicator.

## Tabel Parameter

- **Fungsi menu:** Nilai rupiah yang dicari dari kombinasi beberapa sumbu, mis. kategori bahan kerja × OSP × PD. Dipakai lewat Kolom Turunan mode “Tabel parameter”.
- Satu tabel bisa punya beberapa versi; periode memakai versi terbaru yang sudah berlaku.
- Sumbu terakhir tampil sebagai kolom matriks.

## Tabel Tier Insentif

- **Fungsi menu:** Nominal untuk jabatan+produk bermekanisme “tabel tier” — dicari lewat kombinasi tier orang dan grading cabang (Large/Medium/Small), bukan rumus skor ÷ pembagi × pagu.
- Nominal diubah langsung di tabel dan tersimpan saat kotaknya ditinggalkan. … berarti kombinasi itu belum diisi — bukan nol sengaja. Grading cabang diatur di Grading Cabang.

## Target Indicator

- **Fungsi menu:** Satu tempat untuk melihat dan memperbarui target semua indikator per jabatan. Perubahan langsung dipakai Create Indicator dan tercatat di riwayat.
- Bila “Hitung ulang KPI” tidak dicentang, skor baru terbentuk pada penarikan data terjadwal berikutnya.

## Target Tier

- **Fungsi menu:** Target Delq & Coll per periode, kelompok produk (MIX/R2/R4), dan cabang atau area. Dipakai indikator yang di Create Indicator bersumber Tabel Target Tier.

## Tim Saya

- **Fungsi menu:** … orang, periode …. Diurutkan dari skor terendah supaya yang butuh bantuan terlihat lebih dulu.
- Diurutkan dari rata-rata terendah
- Klik satu cabang untuk melihat daftar orangnya. Detail semua indikator bila perlu menelusuri sampai per indikator.

## Tracing KPI

- **Fungsi menu:** Telusuri perhitungan satu NIK, langkah demi langkah — bahan, target, skor, sampai nominal yang diterima.
- Langkah penelusuran formula &amp; bukti data Angka yang tampil dibaca dari hasil mesin hitung, bukan dihitung ulang 1 Ketik NIK karyawan NIK yang terdaftar di Pengguna &amp; Akses. Jabatannya menentukan target dan pagu yang dibaca. 2 Pilih periode Periode berjalan ikut menampilkan baris data mentahnya; periode lampau hanya angka yang tersimpan. 3 Periksa rantainya Bahan → target → skor → bobot → rupiah, lengkap dengan temuan susunan yang janggal.
- — tidak dirujuk reward mana pun
- Angka total skor insentif inilah yang dipakai kartu insentif di bawah — bukan skor KPI. Kalau bobot insentif kosong, indikator itu tidak menyumbang rupiah sama sekali betapapun tinggi skornya.
- Skor diinterpolasi lurus di antara ambang.
- Tidak ada pita maupun ambang KPI 3 — indikator ini memang tidak dinilai lewat skor.
- Peran … tidak pernah menyumbang lewat bobot — sumbangannya ke rupiah dihitung di kartu insentif di bawah.
- Tidak ada gerbang — tidak ada yang menahan pencairan baris ini.
- Angka-angka di poin penentu di atas berasal dari indikator berikut. Buka masing-masing untuk melihat bahan dan rumusnya.
- Faktor pengakuan sebagian (mis. karena jabatannya juga menghandle produk lain) diterapkan sebelum pencapaian dicocokkan ke target/pita.
- Jumlah baris mentah tidak ditampilkan untuk periode lampau, karena data mentah hanya menyimpan tarikan terkini.
- Jabatan yang menghandle beberapa produk bermekanisme pagu: skor seluruh produknya dijumlahkan dulu dan dinilai terhadap ambang minimal. Pembagi dan pagu tidak ikut dijumlahkan karena satu orang hanya punya satu pagu. Nominal jabatan lalu dibagi ke tiap produk sesuai porsi skornya. Di bawah ambang minimal, nominal dasar nol.
- Tabel Parameter: kontrak mendapat nominal bila semua sumbu masuk band dan sel kombinasinya terisi; satu sumbu di luar band membuat nilainya 0 (“Tidak dapat”). Band dicocokkan dengan versi tabel periode berjalan.
- **Insentif penyelesaian:** tiap kontrak ditelusuri dari realisasi, penerima di RAL, tarif, nominal awal, penyesuaian (pelunasan khusus, faktor biaya, PD, porsi), sampai keputusan HO.

## Unggah Data Excel

- **Fungsi menu:** Data karyawan tidak berubah sampai langkah terakhir. Batch sebelumnya tetap tersimpan dan bisa diaktifkan kembali.
- Periode dan jenis data menentukan ke mana baris-baris ini diterbitkan.
- Gunakan sheet KPI Calculation seperti biasa. Sheet dikenali otomatis.
- Pasangkan kolom di berkas Excel dengan kolom sistem.
- Nomor baris merujuk ke baris di berkas Excel Anda.
