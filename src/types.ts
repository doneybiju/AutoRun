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
