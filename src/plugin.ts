import { SimpleJwksCache } from "aws-jwt-verify/jwk";
import { FastifyInstance } from "fastify";
import { createAuther } from "./auther";
import { FastifyAwsJwtVerifyOptions, FastifyAwsJwtVerifyOverrides, overrideOptions, verifyOptions } from "./options";

export const fastifyAwsJwtVerifyPlugin = async(fastify: FastifyInstance, options: FastifyAwsJwtVerifyOptions) => {
    verifyOptions(options)

    // Shared by all handlers so signing keys are only fetched once per user pool
    const jwksCache = new SimpleJwksCache()
    const auther = (overrides?: FastifyAwsJwtVerifyOverrides) =>
        createAuther(overrideOptions(options, overrides), jwksCache)

    fastify.decorate('auth', {
        require: auther,
        client: (...clientIds: string[]) => auther({ clientId: clientIds }),
        groups: (...groups: string[]) => auther({ groups })
    })
}
