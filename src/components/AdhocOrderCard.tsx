import React, { FC, useEffect, useState, useMemo, useCallback } from 'react';
import { Pressable, Alert } from 'react-native';
import { YStack, XStack, Text, Button, Spinner, styled, useTheme } from 'tamagui';
import { FontAwesomeIcon } from '@fortawesome/react-native-fontawesome';
import { faBox, faLocationDot, faEye, faCheck } from '@fortawesome/free-solid-svg-icons';
import { formatDuration, formatMeters, titleize, formatWhatsAppTimestamp } from '../utils/format';
import { translate } from '../utils/localize';
import { getDistance } from '../utils/location';
import { getCurrentDestination } from '../utils/order';
import { Place } from '@fleetbase/sdk';
import { format as formatDate } from 'date-fns';
import { useLocation } from '../contexts/LocationContext';
import { useAuth } from '../contexts/AuthContext';
import useAppTheme from '../hooks/use-app-theme';
import useFleetbase from '../hooks/use-fleetbase';
import OrderProgressBar from './OrderProgressBar';
import LiveOrderRoute from './LiveOrderRoute';
import OrderWaypointList, { WaypointItem } from './OrderWaypointList';
import MultipleCustomerAvatars from './MultipleCustomerAvatars';
import LoadingText from './LoadingText';
import LoadingOverlay from './LoadingOverlay';
import Badge from './Badge';

const INFO_FIELD_VALUE_MIN_HEIGHT = 30;
export const AdhocOrderCard = ({ order, onPress, onAccept }) => {
    const theme = useTheme();
    const { adapter } = useFleetbase();
    const { driver } = useAuth();
    const { location } = useLocation();
    const { isDarkMode } = useAppTheme();
    const [isAccepting, setIsAccepting] = useState(false);

    const destination = useMemo(() => {
        return new Place(getCurrentDestination(order));
    }, [order]);

    const distance = useMemo(() => {
        return getDistance([location.coords.latitude, location.coords.longitude], destination);
    }, [location, destination]);

    const handleAccept = useCallback(async () => {
        Alert.alert(translate('OrderScreen.acceptAdhocTitle'), translate('OrderScreen.acceptAdhocMessage'), [
            {
                text: translate('common.cancel'),
                style: 'cancel',
            },
            {
                text: translate('common.accept'),
                onPress: async () => {
                    setIsAccepting(true);

                    try {
                        await order.start({ assign: driver.id });
                        if (typeof onAccept === 'function') {
                            onAccept(order);
                        }
                    } catch (err) {
                        console.warn('Error assigning driver to ad-hoc order:', err);
                    } finally {
                        setIsAccepting(false);
                    }
                },
            },
        ]);
    }, [order, setIsAccepting]);

    return (
        <Pressable onPress={onPress}>
            <LoadingOverlay isVisible={isAccepting} text={translate('AdhocOrderCard.accepting')} />
            <YStack bg='$info' borderRadius='$4' borderWidth={1} borderColor='$infoBorder'>
                <YStack height={150} borderBottomWidth={1} borderColor='$infoBorder'>
                    <LiveOrderRoute
                        order={order}
                        focusCurrentDestination={true}
                        zoom={7}
                        height={150}
                        edgePaddingTop={70}
                        edgePaddingBottom={30}
                        edgePaddingLeft={30}
                        edgePaddingRight={30}
                        width='100%'
                        borderRadius='$4'
                        borderBottomLeftRadius={0}
                        borderBottomRightRadius={0}
                        scrollEnabled={false}
                    />
                </YStack>
                <YStack flex={1} borderRadius='$4'>
                    <XStack bg='$blue-800' alignItems='center' px='$3' py='$3' mb='$3' borderBottomWidth={1} borderColor='$infoBorder'>
                        <Text color='$infoText' fontSize='$6' fontWeight='bold' flexShrink={1} numberOfLines={2}>
                            {translate('AdhocOrderCard.orderAvailableNearby', { distance: formatMeters(distance) })}
                        </Text>
                    </XStack>
                    <XStack alignItems='start' justifyContent='space-between' px='$3' mb='$3'>
                        <XStack flex={1} gap='$2'>
                            <XStack borderRadius='$4' width={34} height={34} bg='$background' alignItems='center' justifyContent='center'>
                                <FontAwesomeIcon icon={faBox} color={theme.textPrimary.val} size={14} />
                            </XStack>
                            <YStack flex={1} minWidth={0}>
                                {/* A tracking number has no spaces, so without
                                    these it broke mid-token onto a second line
                                    and collided with the status badge. */}
                                <Text color='$textPrimary' fontSize={16} fontWeight='bold' numberOfLines={1} ellipsizeMode='middle'>
                                    {order.getAttribute('tracking_number.tracking_number')}
                                </Text>
                                <Text color='$textPrimary' fontSize={13}>
                                    {formatWhatsAppTimestamp(new Date(order.getAttribute('created_at')))}
                                </Text>
                                <Text color='$textPrimary' fontSize={13}>
                                    {translate('units.away', { distance: formatMeters(distance) })}
                                </Text>
                            </YStack>
                        </XStack>
                        <XStack alignSelf='flex-start' flexShrink={0} ml='$2'>
                            <Badge status={order.getAttribute('status')} numberOfLines={1} />
                        </XStack>
                    </XStack>
                    <YStack px='$3'>
                        <WaypointItem
                            icon={faLocationDot}
                            iconColor={theme['$textPrimary'].val}
                            waypoint={destination.serialize()}
                            title={translate('AdhocOrderCard.pickupDestination')}
                            titleStyle={{ fontWeight: 'bold', fontSize: 14 }}
                        />
                    </YStack>
                    <XStack px='$3' pb='$3' gap='$2'>
                        <YStack flex={1}>
                            <Button onPress={handleAccept} bg='$success' borderColor='$successBorder' borderWidth={1} disabled={isAccepting}>
                                <Button.Icon>{isAccepting ? <Spinner color='$successText' /> : <FontAwesomeIcon icon={faCheck} color={theme['$successText'].val} />}</Button.Icon>
                                <Button.Text color='$successText' numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} flexShrink={1}>
                                    {translate('OrderScreen.acceptOrder')}
                                </Button.Text>
                            </Button>
                        </YStack>
                        {/* Opens the order rather than offering to refuse it:
                            dismissing only hid the card on this phone and told
                            the server nothing, which read as a decline. */}
                        <YStack flex={1}>
                            <Button onPress={onPress} bg='$default' borderColor='$defaultBorder' borderWidth={1} disabled={isAccepting}>
                                <Button.Icon>
                                    <FontAwesomeIcon icon={faEye} color={theme['$defaultText'].val} />
                                </Button.Icon>
                                <Button.Text color='$defaultText' numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} flexShrink={1}>
                                    {translate('AdhocOrderCard.viewDetails')}
                                </Button.Text>
                            </Button>
                        </YStack>
                    </XStack>
                </YStack>
            </YStack>
        </Pressable>
    );
};

export default AdhocOrderCard;
