import { useEffect, useState } from 'react';
import type { UpdateInfo } from '../../../contracts/api';

export function useUpdate(): UpdateInfo | undefined {
  const [info, setInfo] = useState<UpdateInfo>();
  useEffect(() => {
    void window.sandy.update.state().then(setInfo);
    return window.sandy.update.onChange((state) => setInfo((current) => current && { ...current, state }));
  }, []);
  return info;
}
