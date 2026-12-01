import tseslint from "typescript-eslint";

export default tseslint.config({ ignores: ["dist/**", "node_modules/**"] }, ...tseslint.configs.recommended, {
  rules: {
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    // Off on purpose: Nest DI reads constructor parameter types at runtime (emitDecoratorMetadata), so a class
    // like Reflector must stay a value import. Auto-fixing it to `import type` silently breaks injection.
    "@typescript-eslint/consistent-type-imports": "off",
  },
});
