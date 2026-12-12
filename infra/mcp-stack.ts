import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

export const TOKEN_PARAMETER = '/pokeidle-mcp/token';

export interface McpStackProps extends StackProps {
  /** Key of the public URL published in the README (`infra/public-access.json`); rotating it retires the old URL. */
  publicKey?: string;
  /** Receives the kill switch and budget notices. Without it both still work, just silently. */
  alertEmail?: string;
}

export class McpStack extends Stack {
  constructor(scope: Construct, id: string, props: McpStackProps = {}) {
    super(scope, id, props);

    const root = new URL('..', import.meta.url).pathname;
    const shared = {
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      depsLockFilePath: `${root}package-lock.json`,
      projectRoot: root,
      bundling: {
        format: OutputFormat.ESM,
        target: 'node24',
        sourceMap: true,
        mainFields: ['module', 'main'],
        // CommonJS dependencies inside an ESM bundle still call `require`.
        banner: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    };

    const mcp = new NodejsFunction(this, 'Mcp', {
      ...shared,
      entry: `${root}src/transports/lambda.ts`,
      handler: 'handler',
      memorySize: 1024,
      timeout: Duration.seconds(30),
      // Cost ceiling: at most 2 concurrent executions; the rest get 429 and are not billed.
      reservedConcurrentExecutions: 2,
      environment: {
        POKEIDLE_MCP_TOKEN: ssm.StringParameter.valueForStringParameter(this, TOKEN_PARAMETER),
        POKEIDLE_MCP_PUBLIC_KEY: props.publicKey ?? '',
        POKEIDLE_MCP_CACHE: '/tmp/pokeidle-mcp',
        NODE_OPTIONS: '--enable-source-maps',
      },
      logGroup: new logs.LogGroup(this, 'McpLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    });
    const url = mcp.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE });

    new events.Rule(this, 'WarmUp', {
      schedule: events.Schedule.rate(Duration.minutes(5)),
      targets: [new targets.LambdaFunction(mcp)],
    });

    const alerts = new sns.Topic(this, 'Alerts');
    if (props.alertEmail) alerts.addSubscription(new subs.EmailSubscription(props.alertEmail));

    const killSwitch = new NodejsFunction(this, 'KillSwitch', {
      ...shared,
      entry: `${root}infra/kill-switch.ts`,
      handler: 'handler',
      timeout: Duration.seconds(10),
      environment: { MCP_FUNCTION_NAME: mcp.functionName },
      logGroup: new logs.LogGroup(this, 'KillSwitchLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    });
    killSwitch.addToRolePolicy(new iam.PolicyStatement({ actions: ['lambda:PutFunctionConcurrency'], resources: [mcp.functionArn] }));
    alerts.addSubscription(new subs.LambdaSubscription(killSwitch));

    // Normal use is dozens of calls per hour; 3000 in 5 minutes (10/s nonstop) can only be abuse.
    new cloudwatch.Alarm(this, 'TooManyInvocations', {
      metric: mcp.metricInvocations({ period: Duration.minutes(5), statistic: 'Sum' }),
      threshold: 3000,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: 'Too many calls to pokeidle-mcp: the kill switch set the function concurrency to zero',
    }).addAlarmAction(new cwActions.SnsAction(alerts));

    if (props.alertEmail) {
      new budgets.CfnBudget(this, 'Budget', {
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
            subscribers: [{ subscriptionType: 'EMAIL', address: props.alertEmail }],
          },
        ],
      });
    }

    new CfnOutput(this, 'BaseUrl', { value: url.url, description: `Append mcp/<key>: the public key or the private token in SSM at ${TOKEN_PARAMETER}` });
    new CfnOutput(this, 'FunctionName', { value: mcp.functionName });
  }
}
