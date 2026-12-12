import { LambdaClient, PutFunctionConcurrencyCommand } from '@aws-sdk/client-lambda';

const lambda = new LambdaClient({});

/** Kill switch: the too-many-invocations alarm lands here and sets the MCP function's concurrency to zero. */
export const handler = async () => {
  await lambda.send(new PutFunctionConcurrencyCommand({ FunctionName: process.env.MCP_FUNCTION_NAME, ReservedConcurrentExecutions: 0 }));
};
