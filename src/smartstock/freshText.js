/* The AI service explains why a result needs a check in long technical sentences. The Fresh page shows one short line instead. */
export function shortReason(reason, L) {
  const t = String(reason || '');
  if (/looks different from the verdict/i.test(t)) return L('Unclear photo. Try one fruit at a time.', 'Gambar kurang jelas. Cuba satu buah setiap kali.');
  if (/only \d+% sure/i.test(t)) return L('Not sure it is fresh. Check for rot.', 'Tidak pasti segar. Semak kalau ada busuk.');
  if (/semi-fresh/i.test(t)) return L('Use soon. Please confirm.', 'Guna segera. Sila sahkan.');
  if (/you said .* sees /i.test(t)) return L('This looks like a different fruit.', 'Ini nampak seperti buah lain.');
  return t;
}
