import { JwksCache } from "aws-jwt-verify/jwk";
import { FastifyRequest } from "fastify";
import { FastifyAwsJwtVerifyOptions } from "./options";
import { getToken } from "./token";
import { createVerify } from "./verify";

export const createAuther = (options: FastifyAwsJwtVerifyOptions, jwksCache: JwksCache) => {
    const verify = createVerify(options, jwksCache)
    return async(req: FastifyRequest) => {
        req.user = await verify(getToken(req, options.tokenProvider))
    }
}

export type Auther = ReturnType<typeof createAuther>
