import { useVoicePage } from '../smartstock/useVoicePage';

export const path = '/profile';
export const title = 'Profile · SmartStock';

// The page itself is drawn by the shared voice engine; this file only says which scene to show.
export default function Profile() {
  useVoicePage('profile');
  return null;
}
