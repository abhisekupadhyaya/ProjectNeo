/** No `REPLICATE_API_TOKEN` (or empty) when starting a run. */
export class ReplicateMissingTokenError extends Error {
  constructor(message = 'REPLICATE_API_TOKEN is not set') {
    super(message);
    this.name = 'ReplicateMissingTokenError';
  }
}

/** User aborted (pause/stop) after cancel was attempted. */
export class ReplicateCanceledError extends Error {
  constructor(message = 'Replicate prediction canceled') {
    super(message);
    this.name = 'ReplicateCanceledError';
  }
}

/** Prediction finished with failed / canceled / aborted status. */
export class ReplicatePredictionFailedError extends Error {
  constructor(
    message: string,
    readonly predictionId: string,
    readonly status: string,
    readonly logs?: string
  ) {
    super(message);
    this.name = 'ReplicatePredictionFailedError';
  }
}

/** Succeeded but output could not be resolved to a downloadable URL. */
export class ReplicateOutputMissingError extends Error {
  constructor(message = 'Replicate output had no usable URL') {
    super(message);
    this.name = 'ReplicateOutputMissingError';
  }
}
