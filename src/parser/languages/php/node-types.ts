export const FUNCTION_TYPES = [
  "function_declaration",
  "method_declaration",
] as const;

export const CLASS_TYPES = [
  "class_declaration",
  "interface_declaration",
  "trait_declaration",
] as const;

export const IMPORT_TYPES = [
  "namespace_use_declaration",
] as const;

export const CALL_TYPES = [
  "function_call_expression",
  "member_call_expression",
  "scoped_call_expression",
] as const;
