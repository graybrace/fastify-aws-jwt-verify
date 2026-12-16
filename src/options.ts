import { CognitoJwtVerifierMultiProperties, CognitoJwtVerifierProperties } from "aws-jwt-verify/cognito-verifier";
import { TokenProvider } from "./token";

type FastifyMultiPoolCognitoOptions = {
    pools: CognitoJwtVerifierMultiProperties[]
}

export type FastifyAwsJwtVerifyOptions = (CognitoJwtVerifierProperties | FastifyMultiPoolCognitoOptions) & {
    /**
     * Specifies how the JWT token is provided in requests
     * - Bearer: given in Authorization header as 'Bearer <TOKEN>'
     *
     * Function specification must accept the request object and
     * return the string token specified in the request
     */
    tokenProvider: TokenProvider
}

export type FastifyAwsJwtVerifyOverrides = Partial<CognitoJwtVerifierProperties & FastifyMultiPoolCognitoOptions & {
    tokenProvider: TokenProvider
}>

/**
 * Apply overrides to the base plugin options. With multiple user pools, fields
 * such as groups and clientId only take effect within each pool, so they must
 * be applied there: set alongside the pools they would be silently ignored.
 */
export const overrideOptions = (
    base: FastifyAwsJwtVerifyOptions,
    { pools: poolsOverride, tokenProvider = base.tokenProvider, ...overrides }: FastifyAwsJwtVerifyOverrides = {}
): FastifyAwsJwtVerifyOptions => {
    const pools = poolsOverride ?? (isMulti(base) ? base.pools : undefined)
    if (!pools) {
        return { ...base, ...overrides, tokenProvider } as FastifyAwsJwtVerifyOptions
    }
    if (overrides.userPoolId && !poolsOverride) {
        // Replace the base pools with a single one, which must be fully specified
        const single = { ...overrides, tokenProvider } as FastifyAwsJwtVerifyOptions
        verifyOptions(single)
        return single
    }
    return {
        pools: pools.map(pool => ({ ...pool, ...overrides }) as CognitoJwtVerifierMultiProperties),
        tokenProvider
    }
}

export const verifyOptions = ({ tokenProvider, ...options }: FastifyAwsJwtVerifyOptions) => {
    if (!tokenProvider) {
        throw new Error('tokenProvider is required')
    }
    if (isMulti(options)) {
        verifyMultiOptions(options)
    } else {
        verifySingleOptions(options)
    }
}

export const isMulti = (options: CognitoJwtVerifierProperties | FastifyMultiPoolCognitoOptions): options is FastifyMultiPoolCognitoOptions => {
    return "pools" in options
}

const getSingleError = (options: CognitoJwtVerifierProperties): string | undefined => {
    if (!options.userPoolId) {
        return 'userPoolId is required'
    }
    if (options.clientId === undefined) {
        return 'clientId must be specified or explicitly null'
    }
    if (options.tokenUse === undefined) {
        return 'tokenUse must be specified or explicitly null'
    }
}

const verifySingleOptions = (options: CognitoJwtVerifierProperties) => {
    const error = getSingleError(options)
    if (error) {
        throw new Error(error)
    }
}

const verifyMultiOptions = (options: FastifyMultiPoolCognitoOptions) => {
    if (!options.pools || options.pools.length === 0) {
        throw new Error('pools must be omitted or nonempty')
    }
    if (options.pools.length <= 1) {
        throw new Error('pools must specify multiple user pools')
    }
    options.pools.forEach((opts, i) => {
        const error = getSingleError(opts)
        if (error) {
            throw new Error(`pools[${i}].${error}`)
        }
    })
}