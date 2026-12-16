import {
    FetchError,
    JwkInvalidKtyError,
    JwkInvalidUseError,
    JwksValidationError,
    JwkValidationError,
    JwtExpiredError,
    JwtInvalidClaimError,
    JwtNotBeforeError,
    JwtParseError,
    ParameterValidationError
} from "aws-jwt-verify/error";
import { Forbidden, InternalServerError, ServiceUnavailable, Unauthorized } from "http-errors";

// Failures to obtain usable signing keys, which say nothing about the token
const SIGNING_KEY_ERRORS = [
    FetchError,
    JwkInvalidKtyError,
    JwkInvalidUseError,
    JwksValidationError,
    JwkValidationError
]

// The library reports a token from an unknown user pool as a parameter error
const isUnknownIssuer = (err: ParameterValidationError) => /^issuer (not configured|must be provided)/.test(err.message)

export const handleError = (err: unknown): never => {
    if (SIGNING_KEY_ERRORS.some(type => err instanceof type)) {
        throw new ServiceUnavailable('Unable to check access to resource')
    } else if (err instanceof ParameterValidationError && isUnknownIssuer(err)) {
        throw new Unauthorized('JWT token issuer not allowed')
    } else if (err instanceof ParameterValidationError) {
        // Don't expose internal JWT verification implementation to API consumer
        throw new InternalServerError('Failed to check access to resource')
    } else if (err instanceof JwtParseError) {
        // Don't expose any more info
        throw new Unauthorized('Unable to parse JWT token')
    } else if (err instanceof JwtNotBeforeError || err instanceof JwtExpiredError) {
        throw new Unauthorized(err.message)
    } else if (err instanceof JwtInvalidClaimError) {
        throw new Forbidden(err.message)
    } else if (err instanceof Error) {
        throw new Unauthorized(err.message)
    } else {
        throw err
    }
}