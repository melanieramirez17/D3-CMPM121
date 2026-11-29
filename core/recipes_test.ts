import { addToInventory, apply, type GameState, recipes } from "./mod.ts";
import {
  assert,
  assertEquals,
  assertExists,
  assertNotEquals,
} from "@std/assert";
import { yields } from "./terrain.ts";

const SEED = 121;

function resetState() {
  const state: GameState = {
    seed: SEED,
    player: { x: 0, y: 0 },
    inventory: [],
    changedCells: [],
    won: false,
  };

  return state;
}

Deno.test("all items can be crafted if materials in inventory", () => {
  // Add required amount of every material that is needed for crafting each recipe
  const state = resetState();
  for (const recipe of recipes) {
    for (const obj of recipe.itemsNeeded) {
      addToInventory(state, obj.item, obj.amount);
    }
  }
  const inventoryBefore = state.inventory.map((object) => ({ ...object }));
  for (const recipe of recipes) {
    apply(state, { type: "craft", recipe: recipe });

    // Check if crafted item is in inventory. If not, returns undefined
    const found = state.inventory.find((object) => {
      return object.item === recipe.craftedItem.item;
    });
    assertExists(found);
  }
  assertNotEquals(inventoryBefore, state.inventory);
});

Deno.test("cannot craft recipes when not enough materials", () => {
  const state = resetState();

  const stateCopy = JSON.parse(JSON.stringify(state));
  for (const recipe of recipes) {
    apply(state, { type: "craft", recipe: recipe });
  }
  assertEquals(stateCopy, state);
});

// Created to cover planted bug
Deno.test("crafting consumes exact amount of ingredients", () => {
  const state = resetState();

  // Create second GameState to hold expected inventory after crafting, one of each ingredient remaining
  const expectedState: GameState = {
    seed: SEED,
    player: { x: 0, y: 0 },
    inventory: [],
    changedCells: [],
    won: false,
  };

  for (const item of recipes[0].itemsNeeded) {
    addToInventory(state, item.item, item.amount + 1);
    addToInventory(expectedState, item.item, 1);
  }
  apply(state, { type: "craft", recipe: recipes[0] });
  addToInventory(
    expectedState,
    recipes[0].craftedItem.item,
    recipes[0].craftedItem.amount,
  );
  assertEquals(state.inventory, expectedState.inventory);
});

Deno.test("all materials needed to craft are obtainable", () => {
  const terrainItems = Object.values(yields);
  const obtainableItems = terrainItems.flat();

  // Put all items you can craft into array of obtainable items
  for (const recipe of recipes) {
    obtainableItems.push(recipe.craftedItem.item);
  }
  // Check each ingredient in recipes and make sure they are obtainable by crafted or gathered materials
  for (const recipe of recipes) {
    for (const obj of recipe.itemsNeeded) {
      assert(obtainableItems.includes(obj.item));
    }
  }
});

Deno.test("a crafted event you keep does not change after a later craft", () => {
  const state = resetState();
  // Choose first recipe in recipe list and add the required materials to inventory to craft it twice
  const firstRecipe = recipes[0];
  for (const ingredient of firstRecipe.itemsNeeded) {
    addToInventory(state, ingredient.item, ingredient.amount * 2);
  }
  const craftedEvent = apply(state, { type: "craft", recipe: firstRecipe });
  const craftedEventCopy = [...craftedEvent];

  apply(state, { type: "craft", recipe: firstRecipe });

  assertEquals(craftedEvent, craftedEventCopy);
});
