/* "What can I say?" — sentences per page, as [english, malay, who]. who: '' everyone, 'm' owner or admin, 'o' owner.
   {a} is the company's first item. Every sentence here must work; keep it that way when adding one. */
export const HELP = {
  any: [['We used 2 kg {a}', 'Guna 2 kilo {a}', ''], ['Price of {a}', 'Berapa harga {a}', '']],
  profile: [['Change my profile photo', 'Tukar gambar profil', ''], ['Change my cover photo', 'Tukar gambar cover', ''], ['Change my username', 'Tukar username saya', ''], ['Turn on notifications', 'Hidupkan notifikasi', ''], ['Log out', 'Log keluar', '']],
  home: [['Give me a summary', 'Ringkasan hari ini', ''], ['Show all tasks', 'Tunjuk semua tugas', ''], ['Add a task to wipe the shelves', 'Tambah tugas lap rak', 'm'],
    ['Fix everything', 'Selesaikan semua', 'm'], ['Play the next 7 days', 'Mainkan ramalan 7 hari', 'm']],
  stock: [['How much {a} is left', '{a} tinggal berapa', ''], ['When does {a} expire', 'Bila {a} luput', ''], ['Receive stock', 'Terima stok', ''], ['Add a new item', 'Tambah item baru', 'm'],
    ['Edit {a}', 'Edit {a}', 'm'], ['Set {a} price to 6 ringgit', 'Tukar harga {a} jadi 6 ringgit', 'm'], ['Count stock', 'Kira stok', 'm'], ['Write off expired stock', 'Tulis off stok luput', 'm'], ['Receive order 12', 'Terima order 12', 'm']],
  fresh: [['Scan this fruit', 'Imbas buah ni', ''], ['Take a photo', 'Ambil gambar', ''], ['Stock in the scan result', 'Masukkan stok dari scan', ''], ['Waste the spoiled fruit', 'Buang buah rosak', ''], ['Clear the result', 'Padam keputusan scan', '']],
  watch: [['Start the camera', 'Mula kamera', 'm'], ['Start detecting', 'Mula pengesanan', 'm'], ['How many on the shelf', 'Ada berapa atas rak', 'm'], ['Stop detecting', 'Henti pengesanan', 'm'], ['Stop the camera', 'Tutup kamera', 'm'], ['Switch to viewer', 'Tukar kepada penonton', 'm']],
  ops: [['What is waiting for approval', 'Apa menunggu kelulusan', 'm'], ['Approve', 'Lulus', 'm'], ['Reject', 'Tolak', 'm'], ['Where is my order', 'Order dah sampai mana', 'm'], ['Cancel order 12', 'Batalkan order 12', 'm']],
  people: [['Add a supplier', 'Tambah pembekal', 'm'], ['Who supplies {a}', 'Siapa pembekal {a}', 'm'], ['Invite a staff member', 'Jemput staf baru', 'm']],
  analytics: [['Show waste trend', 'Tunjuk trend sisa', 'o'], ['Show the last 30 days', 'Tunjuk 30 hari lepas', 'o'], ['Compare with previous', 'Banding dengan sebelum', 'o'], ['Show analytics for {a}', 'Tunjuk analitik {a}', 'o']],
  cost: [['What is the cost of {a}', 'Berapa kos {a}', 'm'], ['Why did costs rise', 'Kenapa kos naik', 'm'], ['Show cost for 30 days', 'Tunjuk kos 30 hari', 'm']],
  audit: [['Show calendar', 'Tunjuk kalendar', ''], ['Show activity yesterday', 'Tunjuk aktiviti semalam', 'm'], ['Show activity this week', 'Tunjuk aktiviti minggu ini', 'm'], ['Who received stock today', 'Siapa terima stok hari ini', 'm'], ['Download the CSV', 'Muat turun CSV', 'm']],
  rules: [['Set ordering to auto order', 'Tukar kepada auto order', 'o'], ['Turn off low stock alerts', 'Matikan amaran stok rendah', 'o'], ['Set write off limit to 30', 'Tukar had tulis off 30', 'o'], ['Set expiry warning to 5 days', 'Tukar amaran luput 5 hari', 'o']],
};
