import { describe, expect, it } from 'vitest';
import { createPollinationModel } from '../../packages/simulation-runtime/src/index';

describe('pollination model', () => {
  it('enforces pollination before fertilisation and germination', () => {
    const model = createPollinationModel();

    expect(() => model.apply('fertilise')).toThrow(/pollen transfer/i);
    model.apply('producePollen');
    model.apply('arrivePollinator');
    model.apply('transferPollen');
    model.apply('fertilise');
    model.apply('formSeed');
    model.apply('germinate');

    expect(model.snapshot()).toMatchObject({
      pollenTransferred: true,
      fertilised: true,
      germinated: true,
    });
  });

  it('rejects duplicate biological events and resets deterministically', () => {
    const model = createPollinationModel();
    model.apply('producePollen');

    expect(() => model.apply('producePollen'))
      .toThrow(/Expected arrivePollinator/);
    model.reset();
    expect(model.snapshot()).toEqual({
      pollenProduced: false,
      pollinatorArrived: false,
      pollenTransferred: false,
      fertilised: false,
      seedFormed: false,
      germinated: false,
      plantMatured: false,
    });
  });
});
