import { describe, expect, it } from 'vitest';
import { createDefaultState, createStateStore, type GameState, type StorageLike } from './gameState';
import { harvest, useCarrotAtSnowman } from './interactions';
import { winterRoom } from './rooms/winterRoom';

// Contract (snowman spot, winter garden):
//  - useCarrotAtSnowman(target) takes a StateStore or a GameState and returns { text }.
//  - With a carrot in the inventory, the first use builds the snowman: state.snowmanBuilt
//    becomes true, the carrot is removed from the inventory, and the text is the boy's
//    short cosy line (non-empty).
//  - With no carrot, nothing is built (snowmanBuilt stays false, the inventory is unchanged)
//    and the text is a hint line (non-empty).
//  - Using the carrot again once the snowman is built changes nothing: snowmanBuilt stays true
//    and a carrot held at that time is not used up.

const CARROT_ID = 'carrot';

const carrot = () => ({
  id: CARROT_ID,
  name: 'Carrot',
  description: 'A carrot pulled from the soil patch.',
  icon: 'carrot',
});

const carrotCount = (s: GameState) => s.inventory.filter((i) => i.id === CARROT_ID).length;

const makeStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
};

/** A started game in the winter garden with the boy holding the given inventory. */
const winterGame = (over: Partial<GameState> = {}): GameState => ({
  ...createDefaultState(),
  started: true,
  world: winterRoom.id,
  screen: 'garden',
  ...over,
});

describe('snowman is not built in a new game', () => {
  it('a new game has no snowman built', () => {
    expect(createDefaultState().snowmanBuilt).toBe(false);
  });
});

describe('building the snowman with a carrot', () => {
  it('builds the snowman', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    expect(state.snowmanBuilt).toBe(true);
  });

  it('consumes the carrot', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    expect(carrotCount(state)).toBe(0);
  });

  it('returns a non-empty cosy line for the boy', () => {
    const { text } = useCarrotAtSnowman(winterGame({ inventory: [carrot()] }));
    expect(text.trim().length).toBeGreaterThan(0);
  });

  it('keeps the other items in the inventory', () => {
    const key = { id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' };
    const state = winterGame({ inventory: [key, carrot()] });
    useCarrotAtSnowman(state);
    expect(state.inventory).toEqual([key]);
  });

  it('works on a carrot from a real harvest of the watered soil patch', () => {
    const state = winterGame({ patch: 'planted', watered: true, inventory: [] });
    harvest(state);
    useCarrotAtSnowman(state);
    expect(state.snowmanBuilt).toBe(true);
    expect(carrotCount(state)).toBe(0);
  });

  it('works through a store and the store keeps the built snowman', () => {
    const store = createStateStore(makeStorage());
    store.update((s) => {
      Object.assign(s, winterGame({ inventory: [carrot()] }));
    });
    useCarrotAtSnowman(store);
    expect(store.state.snowmanBuilt).toBe(true);
    expect(carrotCount(store.state)).toBe(0);
  });
});

describe('using the snowman spot without a carrot', () => {
  it('builds nothing', () => {
    const state = winterGame({ inventory: [] });
    useCarrotAtSnowman(state);
    expect(state.snowmanBuilt).toBe(false);
  });

  it('returns a non-empty hint line', () => {
    const { text } = useCarrotAtSnowman(winterGame({ inventory: [] }));
    expect(text.trim().length).toBeGreaterThan(0);
  });

  it('leaves the inventory unchanged', () => {
    const key = { id: 'key', name: 'Brass key', description: 'Opens something.', icon: 'key' };
    const state = winterGame({ inventory: [key] });
    useCarrotAtSnowman(state);
    expect(state.inventory).toEqual([key]);
  });

  it('gives a hint line, not the build line, when the boy has no carrot', () => {
    const built = useCarrotAtSnowman(winterGame({ inventory: [carrot()] })).text;
    const hint = useCarrotAtSnowman(winterGame({ inventory: [] })).text;
    expect(hint).not.toBe(built);
  });
});

describe('using the carrot at the snowman spot a second time', () => {
  it('keeps the snowman built', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    useCarrotAtSnowman(state);
    expect(state.snowmanBuilt).toBe(true);
  });

  it('does not use up a second carrot', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    state.inventory.push(carrot());
    useCarrotAtSnowman(state);
    expect(carrotCount(state)).toBe(1);
  });

  it('changes nothing in the inventory on repeat uses', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    const afterFirst = structuredClone(state.inventory);
    useCarrotAtSnowman(state);
    expect(state.inventory).toEqual(afterFirst);
  });

  it('returns a non-empty line on the repeat use', () => {
    const state = winterGame({ inventory: [carrot()] });
    useCarrotAtSnowman(state);
    const { text } = useCarrotAtSnowman(state);
    expect(text.trim().length).toBeGreaterThan(0);
  });
});
