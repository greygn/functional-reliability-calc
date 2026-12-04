import { factorsPerGroup } from './factors'

const colors = ['#005bff', '#008778', '#d14a00', '#7f22ef', '#d00072']

export const factorColor = (index: number) => colors[index % factorsPerGroup]
