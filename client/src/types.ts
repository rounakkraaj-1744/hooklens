export type Project = {
  _id: string;
  name: string;
  description: string;
};

export type Endpoint = {
  _id: string;
  name: string;
  endpointId: string;
  destinationUrl?: string;
  isEnabled: boolean;
  projectId: string;
};

export type EventRow = {
  _id: string;
  method: string;
  receivedAt: string;
  deliveryStatus: string;
  contentType: string;
  endpointId: Endpoint | string;
  payloadSize: number;
};
