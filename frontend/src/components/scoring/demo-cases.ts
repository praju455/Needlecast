// These generated inputs were checked against the frozen seed-42 ULB hybrid policy.
export const demoPolicyId = "0c9ab7fffd9459dd5f104817a394db5a20380e48e15de0f43f4f6df10610b648";
export const demoAmount = 42.5;

export function demoTransaction(features: number[]) {
  return {
    ...Object.fromEntries(features.map((value, index) => [`V${index + 1}`, value])),
    Amount: demoAmount,
  };
}

export const demoCases = [
  { label: "Score XGBoost-only case", features: Array<number>(28).fill(0) },
  {
    label: "Score borderline case",
    features: [
      -0.937, -1.368, -0.969, 2.011, 3.636, -1.978, -2.432, -1.696,
      0.207, -2.057, 1.087, -1.891, 0.938, -3.298, -3.896, 1.641,
      1.561, -4.34, 0.249, -0.659, -0.902, -0.213, 6.473, -1.17,
      -1.54, 6.335, 0.082, 3.076,
    ],
  },
];
