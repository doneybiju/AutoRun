export interface Block {
  id: string;
  name: string;
  script_path: string;
  runner_path: string;
  checker_path: string;
  stopper_path: string;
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
  status: ServiceStatus;
  check_output?: string | null;
  order?: number;
}

export interface StopFunctionInfo {
  script_path: string;
  stop_functions: string[];
}
