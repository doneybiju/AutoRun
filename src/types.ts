export type BlockKind = 'script' | 'command';

export interface Block {
  id: string;
  name: string;
  script_path: string;
  kind?: BlockKind;
  command?: string | null;
  working_dir?: string | null;
  auto_start?: boolean;
  order?: number;
}

export enum ServiceStatus {
  Stopped = "Stopped",
  Starting = "Starting",
  Running = "Running",
  Failed = "Failed",
  Active = "Active",
  Inactive = "Inactive",
  SemiActive = "SemiActive",
}

export interface BlockStatus {
  id: string;
  name: string;
  script_path: string;
  kind?: BlockKind;
  command?: string | null;
  working_dir?: string | null;
  status: ServiceStatus;
  check_output?: string | null;
  auto_start?: boolean;
  order?: number;
  script_exists?: boolean;
}

export interface StopFunctionInfo {
  script_path: string;
  stop_functions: string[];
}

export interface ImportBlockPreview {
  name: string;
  kind: BlockKind;
  script_path: string;
  command?: string | null;
  working_dir?: string | null;
  requested_auto_start: boolean;
  script_exists: boolean;
  start_functions: string[];
  stop_functions: string[];
}
