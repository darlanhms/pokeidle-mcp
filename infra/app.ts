import { App } from 'aws-cdk-lib';
import { GithubDeployStack } from './github-stack.ts';
import { McpStack } from './mcp-stack.ts';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-2' };

new GithubDeployStack(app, 'PokeidleMcpGithub', { env, subPrefix: 'repo:darlanhms@50335402/pokeidle-mcp@1493934092' });
new McpStack(app, 'PokeidleMcp', { env, alertEmail: process.env.ALERT_EMAIL || undefined });
