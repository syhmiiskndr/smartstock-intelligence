// Company recipes: name matching (English / Malay), times, amounts and shortages. Run: node src/smartstock/test/recipes.test.mjs
import { matchRecipes, pickRecipe, recipeTimes, recipeLines, lineGrams } from '../recipes.js';
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

const R = [
  { id: 1, name: 'Banana cake', servings: 1, items: [{ p: '3', qty: 0.5, uom: 'kg' }, { p: '8', qty: 0.2, uom: 'kg' }] },
  { id: 2, name: 'Fruit salad', servings: 4, items: [{ p: '1', qty: 0.3, uom: 'kg' }, { p: '9', qty: 1, uom: 'pcs' }] },
  { id: 3, name: 'Cake', servings: 1, items: [{ p: '1', qty: 0.1, uom: 'kg' }] },
  { id: 4, name: 'Kek Oren', servings: 1, items: [{ p: '2', qty: 0.4, uom: 'kg' }] },
];

ok(pickRecipe('make banana cake', R).recipe.id === 1, '1. "make banana cake" finds Banana cake (longer name beats "Cake")');
ok(pickRecipe('nak buat kek pisang', R).recipe.id === 1, '2. Malay "kek pisang" finds the English-named recipe');
ok(pickRecipe('make an orange cake', R).recipe.id === 4, '3. English "orange cake" finds the Malay-named "Kek Oren"');
ok(pickRecipe('make 2 banana cakes', R).recipe.id === 1, '4. plural "cakes" still matches');
ok(pickRecipe('make a cake', R).recipe.id === 3, '5. plain "cake" finds Cake only');
ok(pickRecipe('how much banana left', R) === null, '6. no recipe in a stock question');
ok(matchRecipes('make fruit salad', R).length === 1, '7. "fruit salad" matches once');
ok(pickRecipe('cake', [{ id: 8, name: 'Cake' }, { id: 9, name: 'Kek' }]).ambiguous.length === 2, '8. a true tie is reported as ambiguous');
ok(pickRecipe('banana cake', []) === null && pickRecipe('banana cake', undefined) === null, '9. no recipes saved: nothing matches');

ok(recipeTimes('make banana cake') === 1, '10. times default 1');
ok(recipeTimes('make 2 banana cakes') === 2 && recipeTimes('banana cake x3') === 3 && recipeTimes('buat kek pisang dua kali') === 2, '11. times from "2", "x3", "dua kali"');
ok(recipeTimes('need 500 g banana for cake') === 1, '12. a weight is not a number of batches');

ok(lineGrams(0.5, 'kg') === 500 && lineGrams(250, 'g') === 250 && lineGrams(2, 'pcs') === 0, '13. grams only for weights');
const P = [{ id: '3', qty: 0.6 }, { id: '8', qty: 0.1 }];
const ls = recipeLines(R[0], 2, P);
ok(ls[0].need === 1 && ls[0].grams === 1000 && ls[0].short === true, '14. x2 banana needs 1 kg (have 0.6): short');
ok(ls[1].need === 0.4 && ls[1].short === true && recipeLines(R[0], 1, [{ id: '3', qty: 5 }, { id: '8', qty: 5 }]).every((l) => !l.short), '15. enough stock: nothing short');
ok(recipeLines(R[1], 1, []).every((l) => l.p === null && l.short), '16. a product the app does not know counts as short');
