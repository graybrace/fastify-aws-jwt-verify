import { CognitoJwtVerifier } from "aws-jwt-verify";
import { JwksCache } from "aws-jwt-verify/jwk";
import { CognitoIdOrAccessTokenPayload } from "aws-jwt-verify/jwt-model";
import { handleError } from "./errors";
import { FastifyAwsJwtVerifyOptions, isMulti } from "./options";

export type UserPayload = CognitoIdOrAccessTokenPayload<unknown, unknown>

// The library's conditional types can't tell which properties were already
// supplied at creation time when given non-literal options
interface TokenVerifier {
    verify: (token: string) => Promise<UserPayload>
}

/**
 * Create a reusable verification function. Invalid options throw here rather
 * than on each request, and verifiers given the same cache share signing keys.
 */
export const createVerify = ({ tokenProvider: _, ...options }: FastifyAwsJwtVerifyOptions, jwksCache: JwksCache) => {
    const verifier = (isMulti(options)
        ? CognitoJwtVerifier.create(options.pools, { jwksCache })
        : CognitoJwtVerifier.create(options, { jwksCache })) as unknown as TokenVerifier

    return async(token: string): Promise<UserPayload> => {
        try {
            return await verifier.verify(token)
        } catch (err) {
            return handleError(err)
        }
    }
}
