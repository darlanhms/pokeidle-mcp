import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as events from 'aws-cdk-lib/aws-events';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

export const PARAMETRO_TOKEN = '/pokeidle-mcp/token';

export interface PokeidleMcpProps extends StackProps {
  /** Recebe o aviso do disjuntor e do orçamento. Sem ele, os dois continuam funcionando, só que calados. */
  emailAlertas?: string;
}

export class PokeidleMcpStack extends Stack {
  constructor(scope: Construct, id: string, props: PokeidleMcpProps = {}) {
    super(scope, id, props);

    const raiz = new URL('..', import.meta.url).pathname;
    const comum = {
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      depsLockFilePath: `${raiz}package-lock.json`,
      projectRoot: raiz,
      bundling: {
        format: OutputFormat.ESM,
        target: 'node24',
        sourceMap: true,
        mainFields: ['module', 'main'],
        // Dependências CommonJS dentro de um bundle ESM ainda chamam `require`.
        banner: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    };

    const mcp = new NodejsFunction(this, 'Mcp', {
      ...comum,
      entry: `${raiz}src/transports/lambda.ts`,
      handler: 'handler',
      memorySize: 1024,
      timeout: Duration.seconds(30),
      // Teto de custo: no máximo 2 execuções ao mesmo tempo; o excedente leva 429 e não é cobrado.
      reservedConcurrentExecutions: 2,
      environment: {
        POKEIDLE_MCP_TOKEN: ssm.StringParameter.valueForStringParameter(this, PARAMETRO_TOKEN),
        POKEIDLE_MCP_CACHE: '/tmp/pokeidle-mcp',
        NODE_OPTIONS: '--enable-source-maps',
      },
      logGroup: new logs.LogGroup(this, 'McpLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    });
    const url = mcp.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE });

    new events.Rule(this, 'Aquecer', {
      schedule: events.Schedule.rate(Duration.minutes(5)),
      targets: [new targets.LambdaFunction(mcp)],
    });

    const alertas = new sns.Topic(this, 'Alertas');
    if (props.emailAlertas) alertas.addSubscription(new subs.EmailSubscription(props.emailAlertas));

    const desligar = new NodejsFunction(this, 'Desligar', {
      ...comum,
      entry: `${raiz}infra/desligar.ts`,
      handler: 'handler',
      timeout: Duration.seconds(10),
      environment: { FUNCAO_MCP: mcp.functionName },
      logGroup: new logs.LogGroup(this, 'DesligarLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    });
    desligar.addToRolePolicy(new iam.PolicyStatement({ actions: ['lambda:PutFunctionConcurrency'], resources: [mcp.functionArn] }));
    alertas.addSubscription(new subs.LambdaSubscription(desligar));

    // Uso normal são dezenas de chamadas por hora; 3000 em 5 minutos (10/s sem parar) só é abuso.
    new cloudwatch.Alarm(this, 'ExcessoDeChamadas', {
      metric: mcp.metricInvocations({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 3000,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'Chamadas demais no pokeidle-mcp: o disjuntor zerou a concorrência da função',
    }).addAlarmAction(new cwActions.SnsAction(alertas));

    if (props.emailAlertas) {
      new budgets.CfnBudget(this, 'Orcamento', {
        budget: {
          budgetName: 'pokeidle-mcp-lambda',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: 1, unit: 'USD' },
          costFilters: { Service: ['AWS Lambda'] },
        },
        notificationsWithSubscribers: [
          {
            notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 100, thresholdType: 'PERCENTAGE' },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.emailAlertas }],
          },
        ],
      });
    }

    new CfnOutput(this, 'UrlBase', { value: url.url, description: `Some /mcp/<token> ao fim; o token está no SSM em ${PARAMETRO_TOKEN}` });
    new CfnOutput(this, 'NomeDaFuncao', { value: mcp.functionName });
  }
}
