import { Construct } from "constructs";
import { Stack, StackProps } from "aws-cdk-lib";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import * as codebuild from "aws-cdk-lib/aws-codebuild";
import { CodePipeline, CodePipelineSource, ShellStep, ManualApprovalStep } from "aws-cdk-lib/pipelines";
import { CdkpipelinesSuomifiStage } from "./cdkpipelines-suomifi-stage";

/**
 * The stack that defines the application pipeline
 */
export class CdkpipelinesSuomifiPipelineStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps, environment: string) {
    super(scope, id, props);

    const pipeline = new CodePipeline(this, "Pipeline", {
      // The pipeline name
      pipelineName: "HassuSuomifiPipeline",

      codeBuildDefaults: {
        buildEnvironment: {
          buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
        },
        partialBuildSpec: codebuild.BuildSpec.fromObject({
          phases: {
            install: {
              "runtime-versions": { nodejs: "24" },
              commands: ["npm install -g npm@11.21.3"],
            },
          },
        }),
      },

      // How it will be built and synthesized
      synth: new ShellStep("Synth", {
        env: {
          ENVIRONMENT: environment,
          npm_config_strict_allow_scripts: "true",
        },
        // Where the source can be found
        input: CodePipelineSource.connection("finnishtransportagency/hassu-suomifi", "main", {
          connectionArn: StringParameter.valueForStringParameter(this, "/outputs/GitHubConnectionArn"),
          triggerOnPush: environment === "dev",
        }),

        commands: ["npm ci", "npm run build", "npm run cdk synth"],
        primaryOutputDirectory: "cdk.out",
      }),
    });

    // create options where prod env will have manual approval pre step
    const manualApprovalOptions =
      environment === "dev"
        ? {
            pre: [new ManualApprovalStep("DeployToDev")],
          }
        : {
            pre: [new ManualApprovalStep("DeployToProd")],
          };

    // This is where we add the application stages
    pipeline.addStage(
      new CdkpipelinesSuomifiStage(
        this,
        environment === "dev" ? "Dev" : "Prod",
        {
          env: {
            account: process.env.CDK_DEFAULT_ACCOUNT,
            region: process.env.CDK_DEFAULT_REGION,
          },
        },
        environment
      ),
      manualApprovalOptions
    );
  }
}
