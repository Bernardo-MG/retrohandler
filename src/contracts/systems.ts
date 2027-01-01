export interface SystemDefinition {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string | null;
  readonly extensions: readonly string[];
  /** Automatically select a single cartridge launch path. Defaults to false. */
  readonly autoSelectEntryPoint?: boolean;
}

export interface SystemCatalogueDefinition {
  readonly systems: readonly SystemDefinition[];
}

export interface SystemConfigurationSnapshot {
  catalogue: SystemCatalogueDefinition;
  warning: string | null;
}
