import environmentName from './environment';

export interface Expose {
    stack: boolean;
    developerMessage: boolean;
}

// The stack and the developer message carry server paths, module names and sometimes database errors.
// Whoever triggers the error reads the response, so in production both stay out unless asked for.
export const resolveExpose = (options: any): Expose => {
    const byDefault = environmentName(options) !== 'production';
    return {
        stack: options?.expose?.stack ?? byDefault,
        developerMessage: options?.expose?.developerMessage ?? byDefault,
    };
};

export default resolveExpose;
