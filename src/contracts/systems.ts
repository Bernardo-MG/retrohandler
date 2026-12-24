export interface SystemDefinition {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string | null;
  readonly extensions: readonly string[];
}

export interface SystemCatalogueDefinition {
  readonly systems: readonly SystemDefinition[];
}

export interface SystemConfigurationSnapshot {
  catalogue: SystemCatalogueDefinition;
  warning: string | null;
}
