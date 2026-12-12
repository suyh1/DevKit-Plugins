import { register } from '../../sdk/tool';

register(['demo-upper'], ({ input }) => input.toUpperCase());
