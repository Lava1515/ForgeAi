import React from 'react';
import { navSectionsOf } from '../nav.js';
import SectionHost from '../app/SectionHost.jsx';
import ProductsCatalog from './ProductsCatalog.jsx';
import Scheduled from './Scheduled.jsx';

export { SectionHost }; // kept for importers that still take it from here

export default function Library({ section, onSection, channelSwitchCount }) {
  return (
    <SectionHost
      label="Library section"
      idPrefix="library"
      sections={navSectionsOf('products')}
      active={section}
      onSelect={onSection}
      panels={{
        products: <ProductsCatalog key={channelSwitchCount} />,
        scheduled: <Scheduled />,
      }}
    />
  );
}
