import type { Address } from "./validation.js";

type Environment = "development" | "test" | "production";

export function createRoutingAdapter(values: NodeJS.ProcessEnv, environment: Environment) {
  const testDistance = values.BOOKING_TEST_DISTANCE_METRES;
  if (testDistance === undefined) return async (_pickup: Address, _dropoff: Address) => null;
  if (environment === "production" || !/^\d+$/.test(testDistance) || !Number.isSafeInteger(Number(testDistance))) {
    throw new Error("Missing or invalid configuration: BOOKING_TEST_DISTANCE_METRES");
  }
  const distance = Number(testDistance);
  return async (_pickup: Address, _dropoff: Address) => distance;
}
