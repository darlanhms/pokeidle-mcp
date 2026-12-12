import { App } from 'aws-cdk-lib';
import { GithubDeployStack } from './github-stack.ts';
import { PokeidleMcpStack } from './pokeidle-mcp-stack.ts';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'us-east-2' };

new GithubDeployStack(app, 'PokeidleMcpGithub', { env, prefixoSub: 'repo:darlanhms@50335402/pokeidle-mcp@1493934092' });
new PokeidleMcpStack(app, 'PokeidleMcp', { env, emailAlertas: process.env.ALERT_EMAIL || undefined });
