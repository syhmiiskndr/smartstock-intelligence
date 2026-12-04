import { useVoicePage } from '../smartstock/useVoicePage';

export const path = '/recipes';
export const title = 'Recipes · SmartStock';

// The page itself is drawn by the shared voice engine; this file only says which scene to show.
export default function Recipes() {
  useVoicePage('recipes');
  return null;
}
