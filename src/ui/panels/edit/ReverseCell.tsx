import * as actions from '../../actions.ts';
import { Cell } from '../../parts/buttons.tsx';

export const ReverseCell = ({ more }: { more?: string }) => <Cell icon="reverse" caption="Reverse" name="Reverse the direction" more={more} onClick={actions.reverseSelected} />;
