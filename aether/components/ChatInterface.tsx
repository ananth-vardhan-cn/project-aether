import React from 'react';
import dynamic from 'next/dynamic';
import { ViewState } from '../types';
import type { ChatInterfaceProps } from './chat/chatInterfaceTypes';
import { LandingHero } from './chat/LandingHero';

const BuildingChat = dynamic(
    () => import('./chat/BuildingChat').then((mod) => mod.BuildingChat),
    {
        ssr: false,
        loading: () => <div className="flex-1 flex flex-col h-full w-full bg-background" />,
    }
);

export const ChatInterface: React.FC<ChatInterfaceProps> = React.memo((props) => {
    if (props.viewState === ViewState.LANDING) return <LandingHero {...props} />;
    return <BuildingChat {...props} />;
});

ChatInterface.displayName = 'ChatInterface';
