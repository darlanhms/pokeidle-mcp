import { LambdaClient, PutFunctionConcurrencyCommand } from '@aws-sdk/client-lambda';

const lambda = new LambdaClient({});

/** Disjuntor: o alarme de excesso de chamadas cai aqui e zera a concorrência do MCP, que passa a recusar tudo. */
export const handler = async () => {
  await lambda.send(
    new PutFunctionConcurrencyCommand({ FunctionName: process.env.FUNCAO_MCP, ReservedConcurrentExecutions: 0 }),
  );
};
