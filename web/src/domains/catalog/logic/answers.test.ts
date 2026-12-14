import { describe, expect, it } from "vitest";
import {
  emptyAnswers,
  initialAnswers,
  OUTDOOR_LIMITS,
  OUTDOOR_TYPES,
  toRequestBody,
} from "./answers";

describe("toRequestBody", () => {
  it("sends nothing for answers that say none, since a missing section means none", () => {
    expect(toRequestBody(emptyAnswers())).toEqual({});
  });

  it("sends each section that has an answer and leaves the others out", () => {
    const answers = { ...emptyAnswers(), pets: ["dog", "cat"] };
    expect(toRequestBody(answers)).toEqual({ pets: ["dog", "cat"] });
  });

  it("leaves outdoor out when all three counts are 0", () => {
    expect(toRequestBody(emptyAnswers()).outdoor).toBeUndefined();
  });

  it("sends all three outdoor counts once any is above 0", () => {
    const answers = { ...emptyAnswers(), outdoor: { balconies: 0, yards: 0, gardens: 2 } };
    expect(toRequestBody(answers)).toEqual({ outdoor: { balconies: 0, yards: 0, gardens: 2 } });
  });

  it("sends all the room counts once any room is counted", () => {
    const answers = { ...emptyAnswers(), rooms: { ...emptyAnswers().rooms, bathrooms: 2 } };
    expect(toRequestBody(answers)).toEqual({
      rooms: { bedrooms: 0, bathrooms: 2, kitchens: 0, livingRooms: 0, laundryAreas: 0 },
    });
  });

  it("sends collection days as 0 = Sunday wire numbers, in order, for the stream that has some", () => {
    const answers = { ...emptyAnswers(), collection: { trash: [5, 2], recycling: [] } };
    expect(toRequestBody(answers)).toEqual({ collection: { trash: [2, 5], recycling: [] } });
  });

  it("sends habits once any differs from the default", () => {
    const answers = { ...emptyAnswers(), habits: { cooking: "daily", dishwasher: false, washingMachine: false } };
    expect(toRequestBody(answers)).toEqual({ habits: { cooking: "daily", dishwasher: false, washingMachine: false } });
    const appliance = { ...emptyAnswers(), habits: { cooking: "sometimes", dishwasher: true, washingMachine: false } };
    expect(toRequestBody(appliance).habits?.dishwasher).toBe(true);
  });

  it("does not share the state's lists with the body", () => {
    const answers = { ...emptyAnswers(), pets: ["dog"] };
    expect(toRequestBody(answers).pets).not.toBe(answers.pets);
  });
});

describe("initialAnswers", () => {
  it("starts with one of each common room and nothing else", () => {
    expect(toRequestBody(initialAnswers())).toEqual({
      rooms: { bedrooms: 1, bathrooms: 1, kitchens: 1, livingRooms: 1, laundryAreas: 0 },
    });
  });
});

describe("outdoor areas", () => {
  it("start with none, in emptyAnswers and in initialAnswers", () => {
    expect(emptyAnswers().outdoor).toEqual({ balconies: 0, yards: 0, gardens: 0 });
    expect(initialAnswers().outdoor).toEqual({ balconies: 0, yards: 0, gardens: 0 });
  });

  it("have three types in display order, each 0 to 10, as the API takes them", () => {
    expect(OUTDOOR_TYPES).toEqual(["balconies", "yards", "gardens"]);
    expect(OUTDOOR_LIMITS).toEqual({ balconies: 10, yards: 10, gardens: 10 });
  });
});
