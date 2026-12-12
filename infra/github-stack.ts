import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

export interface GithubProps extends StackProps {
  /**
   * Prefixo do `sub` do token OIDC do repositório, como o GitHub informa em
   * `gh api repos/<dono>/<repo>/actions/oidc/customization/sub` (`sub_claim_prefix`). Repositórios novos usam o
   * formato imutável, com os ids numéricos (`repo:dono@id/repo@id`), que não muda se o repositório for renomeado.
   */
  prefixoSub: string;
}

/**
 * O GitHub Actions entra na AWS por OIDC, sem chave guardada no GitHub. A role só pode assumir as roles do
 * bootstrap do CDK, e só a partir da branch main do repositório.
 */
export class GithubDeployStack extends Stack {
  constructor(scope: Construct, id: string, props: GithubProps) {
    super(scope, id, props);

    const provedor = new iam.OidcProviderNative(this, 'GithubOidc', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    const role = new iam.Role(this, 'DeployRole', {
      roleName: 'pokeidle-mcp-github-deploy',
      assumedBy: new iam.WebIdentityPrincipal(provedor.oidcProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': `${props.prefixoSub}:ref:refs/heads/main`,
        },
      }),
    });
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-${this.region}`],
      }),
    );

    // Para o pipeline conferir o endpoint depois do deploy.
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/pokeidle-mcp/token`],
      }),
    );

    new CfnOutput(this, 'DeployRoleArn', { value: role.roleArn });
  }
}
