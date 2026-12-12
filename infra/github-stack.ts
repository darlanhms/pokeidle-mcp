import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { TOKEN_PARAMETER } from './mcp-stack.ts';

export interface GithubDeployProps extends StackProps {
  /**
   * Prefix of the OIDC token `sub` claim for the repository, as GitHub reports it in
   * `gh api repos/<owner>/<repo>/actions/oidc/customization/sub` (`sub_claim_prefix`). New repositories use the
   * immutable format with numeric ids (`repo:owner@id/repo@id`), which survives renames.
   */
  subPrefix: string;
}

/**
 * GitHub Actions signs in to AWS through OIDC, with no key stored on GitHub. The role can only assume the CDK
 * bootstrap roles, and only from the repository's main branch.
 */
export class GithubDeployStack extends Stack {
  constructor(scope: Construct, id: string, props: GithubDeployProps) {
    super(scope, id, props);

    const provider = new iam.OidcProviderNative(this, 'GithubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    const role = new iam.Role(this, 'DeployRole', {
      roleName: 'pokeidle-mcp-github-deploy',
      assumedBy: new iam.WebIdentityPrincipal(provider.oidcProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': `${props.subPrefix}:ref:refs/heads/main`,
        },
      }),
    });
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-${this.region}`],
      }),
    );
    // Lets the pipeline check the endpoint after deploying.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter${TOKEN_PARAMETER}`],
      }),
    );

    new CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
  }
}
